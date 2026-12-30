import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { env } from './env';
import { openDb } from './db';
import { audit, clientIp, csrfGuard, currentSession, enroll, login, logout, ownerExists, pruneAuthTables, requireAuth, setSessionCookie } from './auth';
import { newSetupCode, sha256 } from './crypto';
import { authenticationOptions, passkeyCount, registrationOptions, savePasskey, verifyRegistration } from './passkeys';
import { exchange, linkToken, removeItem, syncItem } from './plaid';
import { STATE_KEYS, MANUAL_ID, addManualTx, cleanManualTx, cleanTxPatch, patchTransactions, putState, validState, vault } from './state';
import type { StateKey } from './state';

const db = await openDb();
const app = new Hono();

app.use('*', secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", 'https://cdn.plaid.com'],
    frameSrc: ['https://cdn.plaid.com'],
    connectSrc: ["'self'", 'https://*.plaid.com'],
    imgSrc: ["'self'", 'data:'],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ['https://fonts.gstatic.com'],
    objectSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
  },
  strictTransportSecurity: env.prod ? 'max-age=63072000; includeSubDomains; preload' : false,
  referrerPolicy: 'no-referrer',
  crossOriginEmbedderPolicy: false, // Plaid Link runs in a cross-origin iframe
}));
app.use('*', async (c, next) => {
  await next();
  c.header('X-Robots-Tag', 'noindex, nofollow'); // keep it out of search engines
  if (c.req.path.startsWith('/api/')) c.header('Cache-Control', 'no-store');
});
app.use('/api/*', bodyLimit({ maxSize: 2 * 1024 * 1024, onError: (c) => c.json({ error: 'Too large' }, 413) }));
app.use('/api/*', csrfGuard);

/* ---------- public: only what the sign-in screen needs ---------- */

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const ua = (c: { req: { header: (k: string) => string | undefined } }) => c.req.header('user-agent') ?? '';
const enrollOpen = async () => (await db.query(
  'select 1 from owner where id = 1 and enroll_hash is not null and enroll_expires_at > now()')).length > 0;

app.get('/api/session', async (c) => {
  const setupComplete = await ownerExists(db);
  const keys = setupComplete ? await passkeyCount(db) : 0;
  return c.json({
    authenticated: !!(await currentSession(db, c)),
    setupComplete,
    // No passkey yet: the sign-in page offers "Set up Face ID" with the code from owner:setup.
    needsPasskey: setupComplete && keys === 0,
    enrollOpen: setupComplete && keys === 0 && await enrollOpen(),
  });
});

app.post('/api/login/options', async (c) => {
  if (!(await passkeyCount(db))) return c.json({ error: 'No passkey set up yet' }, 409);
  const options = await authenticationOptions(db, clientIp(c));
  return options ? c.json(options) : c.json({ error: 'Too many attempts. Try again in a while.' }, 429);
});

app.post('/api/login', async (c) => {
  const body = await c.req.json().catch(() => null) as { password?: unknown; response?: unknown } | null;
  const r = await login(db, str(body?.password, 256), body?.response ?? null, clientIp(c), ua(c));
  if (!r.ok) return c.json({ error: r.error }, r.status);
  setSessionCookie(c, r.token);
  return c.json({ ok: true });
});

// Registering the first passkey. Only possible while a fresh setup code from owner:setup is live.
app.post('/api/enroll/options', async (c) => {
  if (!(await enrollOpen())) return c.json({ error: 'That code has expired or was used. Make a new one.' }, 409);
  const options = await registrationOptions(db, clientIp(c));
  return options ? c.json(options) : c.json({ error: 'Too many attempts. Try again in a while.' }, 429);
});

app.post('/api/enroll', async (c) => {
  const body = await c.req.json().catch(() => null) as { password?: unknown; code?: unknown; response?: unknown; label?: unknown } | null;
  const r = await enroll(db, str(body?.password, 256), str(body?.code, 32), body?.response ?? null, str(body?.label, 60), clientIp(c), ua(c));
  if (!r.ok) return c.json({ error: r.error }, r.status);
  setSessionCookie(c, r.token);
  return c.json({ ok: true });
});

app.post('/api/logout', async (c) => { await logout(db, c); return c.json({ ok: true }); });

/* ---------- everything else needs a session ---------- */

const api = new Hono();
api.use('*', requireAuth(db));

api.post('/logout-all', async (c) => {
  await logout(db, c, true);
  await audit(db, 'logout.all', clientIp(c));
  return c.json({ ok: true });
});

// A one-time code for setting up Face ID on another device (a new phone, a non-Apple laptop).
// Works once, for 10 minutes, and still needs your password on that device.
api.post('/passkeys/invite', async (c) => {
  const code = newSetupCode();
  await db.query("update owner set enroll_hash = $1, enroll_expires_at = now() + interval '10 minutes' where id = 1",
    [sha256(code.replace(/-/g, ''))]);
  await audit(db, 'passkey.invite', clientIp(c));
  return c.json({ code, minutes: 10 });
});

api.get('/passkeys', async (c) => c.json(await db.query(
  'select id, label, device_type, backed_up, created_at, last_used_at from passkeys order by created_at')));

api.post('/passkeys/options', async (c) => {
  const options = await registrationOptions(db, clientIp(c));
  return options ? c.json(options) : c.json({ error: 'Too many attempts. Try again in a while.' }, 429);
});

api.post('/passkeys', async (c) => {
  const body = await c.req.json().catch(() => null) as { response?: unknown; label?: unknown } | null;
  const key = await verifyRegistration(db, body?.response ?? null, clientIp(c));
  if (!key) return c.json({ error: 'That passkey couldn’t be added.' }, 400);
  const label = str(body?.label, 60) || 'Passkey';
  await savePasskey(db, key, label);
  await audit(db, 'passkey.added', clientIp(c), { label });
  return c.json({ ok: true });
});

api.delete('/passkeys/:id', async (c) => {
  if ((await passkeyCount(db)) <= 1) return c.json({ error: 'You can’t remove your only passkey.' }, 409);
  const rows = await db.query('delete from passkeys where id = $1 returning id', [c.req.param('id').slice(0, 500)]);
  if (!rows.length) return c.json({ error: 'Not found' }, 404);
  await audit(db, 'passkey.removed', clientIp(c));
  return c.json({ ok: true });
});

api.get('/vault', async (c) => {
  const items = await db.query('select item_id, institution_name, status, error, last_synced_at from plaid_items order by created_at');
  return c.json({ data: await vault(db), items, plaidConfigured: env.plaid.configured, plaidEnv: env.plaid.env });
});

api.put('/state/:key', async (c) => {
  const key = c.req.param('key') as StateKey;
  if (!STATE_KEYS.includes(key)) return c.json({ error: 'Unknown key' }, 404);
  const value = await c.req.json().catch(() => undefined);
  if (!validState(key, value)) return c.json({ error: 'Invalid data' }, 400);
  await putState(db, key, value);
  return c.json({ ok: true });
});

api.patch('/transactions', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!Array.isArray(body) || body.length > 5000) return c.json({ error: 'Invalid' }, 400);
  const items: { id: string; patch: ReturnType<typeof cleanTxPatch> & object }[] = [];
  for (const x of body) {
    const patch = cleanTxPatch(x?.patch);
    if (typeof x?.id !== 'string' || x.id.length > 100 || !patch) return c.json({ error: 'Invalid change' }, 400);
    items.push({ id: x.id, patch });
  }
  await patchTransactions(db, items);
  return c.json({ ok: true });
});

api.post('/transactions', async (c) => {
  const t = cleanManualTx(await c.req.json().catch(() => null));
  if (!t) return c.json({ error: 'Invalid transaction' }, 400);
  const [dupe] = await db.query('select id from transactions where id = $1', [t.id]);
  if (dupe) return c.json({ ok: true });
  if (!(await addManualTx(db, t))) return c.json({ error: 'Unknown account' }, 400);
  return c.json({ ok: true });
});

// Only transactions you added by hand can be deleted; bank ones you hide instead.
api.delete('/transactions/:id', async (c) => {
  const id = c.req.param('id');
  if (!MANUAL_ID.test(id)) return c.json({ error: 'Only transactions you added can be deleted' }, 400);
  await db.query('delete from transactions where id = $1', [id]);
  return c.json({ ok: true });
});

api.patch('/accounts/:id', async (c) => {
  const b = await c.req.json().catch(() => null) as { isParent?: unknown; color?: unknown; name?: unknown } | null;
  if (!b) return c.json({ error: 'Invalid' }, 400);
  if (b.isParent !== undefined && typeof b.isParent !== 'boolean') return c.json({ error: 'Invalid' }, 400);
  if (b.color !== undefined && !(typeof b.color === 'string' && /^#[0-9a-f]{6}$/i.test(b.color))) return c.json({ error: 'Invalid' }, 400);
  if (b.name !== undefined && !(typeof b.name === 'string' && b.name.length <= 80)) return c.json({ error: 'Invalid' }, 400);
  await db.query(
    'update accounts set is_parent = coalesce($2, is_parent), color = coalesce($3, color), name = coalesce($4, name), updated_at = now() where id = $1',
    [c.req.param('id'), b.isParent ?? null, b.color ?? null, b.name ?? null]);
  return c.json({ ok: true });
});

/* ---------- Plaid ---------- */

const needPlaid = (c: { json: (b: object, s: 503) => Response }) => c.json({ error: 'Add your Plaid keys to the server’s environment first.' }, 503);

api.post('/plaid/link-token', async (c) => {
  if (!env.plaid.configured) return needPlaid(c);
  const b = await c.req.json().catch(() => ({})) as { itemId?: unknown; kind?: unknown };
  const token = await linkToken(db, typeof b.itemId === 'string' ? b.itemId : undefined, b.kind === 'investments' ? 'investments' : 'bank');
  return c.json({ linkToken: token });
});

api.post('/plaid/exchange', async (c) => {
  if (!env.plaid.configured) return needPlaid(c);
  const b = await c.req.json().catch(() => null) as { publicToken?: unknown } | null;
  if (typeof b?.publicToken !== 'string' || b.publicToken.length > 200) return c.json({ error: 'Invalid' }, 400);
  const itemId = await exchange(db, b.publicToken);
  await audit(db, 'plaid.linked', clientIp(c), { itemId });
  const result = await syncItem(db, itemId).catch((e: Error) => ({ error: e.message }));
  return c.json({ itemId, result });
});

api.post('/sync', async (c) => {
  if (!env.plaid.configured) return needPlaid(c);
  const items = await db.query<{ item_id: string; institution_name: string }>('select item_id, institution_name from plaid_items');
  const results = [];
  for (const it of items) {
    try { results.push({ institution: it.institution_name, ...(await syncItem(db, it.item_id)) }); }
    catch (e) { results.push({ institution: it.institution_name, error: (e as Error).message }); }
  }
  await audit(db, 'sync', clientIp(c), { items: results.length });
  return c.json({ results });
});

api.delete('/plaid/items/:id', async (c) => {
  if (!env.plaid.configured) return needPlaid(c);
  await removeItem(db, c.req.param('id'));
  await audit(db, 'plaid.removed', clientIp(c), { itemId: c.req.param('id') });
  return c.json({ ok: true });
});

app.route('/api', api);
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

app.onError((err, c) => {
  // Plaid (axios) errors carry the request config, including the Plaid secret in its headers,
  // so never log them whole. Keep only Plaid's own code and message, which are safe to show.
  const plaid = (err as { response?: { data?: { error_code?: string; error_message?: string } } }).response?.data;
  if (plaid?.error_code) {
    console.error(`Plaid error ${plaid.error_code}: ${plaid.error_message ?? ''}`);
    const hint = plaid.error_code === 'INVALID_API_KEYS'
      ? ` Check that PLAID_SECRET is the ${env.plaid.env} secret (PLAID_ENV=${env.plaid.env}), then restart the server.`
      : '';
    return c.json({ error: `Plaid: ${plaid.error_message ?? plaid.error_code}.${hint}` }, 502);
  }
  console.error(err instanceof Error ? err.stack ?? err.message : 'Unknown error');
  return c.json({ error: 'Something went wrong.' }, 500);
});

/* ---------- the built app (production) ---------- */

if (env.prod) {
  // Built files have content hashes in their names, so they can be cached forever.
  // A missing one is a real 404: answering with the page instead would blank the app.
  app.use('/assets/*', async (c, next) => { await next(); if (c.res.status === 200) c.header('Cache-Control', 'public, max-age=31536000, immutable'); });
  app.use('/assets/*', serveStatic({ root: './dist' }));
  app.get('/assets/*', (c) => c.text('Not found', 404));
  // The page itself must always be re-checked, so a new deploy is picked up right away.
  app.use('*', async (c, next) => { await next(); if (c.res.headers.get('content-type')?.includes('text/html')) c.header('Cache-Control', 'no-cache'); });
  app.use('/*', serveStatic({ root: './dist' }));
  app.get('*', serveStatic({ path: './dist/index.html' }));
}

setInterval(() => { pruneAuthTables(db).catch(() => {}); }, 60 * 60 * 1000).unref();

serve({ fetch: app.fetch, port: env.port, hostname: env.prod ? '0.0.0.0' : '127.0.0.1' }, (i) => {
  console.log(`Viv’s Vault API on http://${env.prod ? '0.0.0.0' : '127.0.0.1'}:${i.port} (${env.databaseUrl ? 'Postgres' : 'embedded database'}, Plaid ${env.plaid.configured ? env.plaid.env : 'not configured'})`);
});
