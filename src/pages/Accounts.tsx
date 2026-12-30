import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { PALETTE } from '../data/seed';
import { ChevronRight } from 'lucide-react';
import { usePlaidLink } from 'react-plaid-link';
import type { AccountType } from '../types';
import { useVault } from '../store';
import type { Remote } from '../store';
import { addPasskey, exchangeToken, inviteDevice, linkToken, listPasskeys, logoutEverywhere, removeItem, removePasskey } from '../api';
import type { Passkey } from '../api';
import { money2, money } from '../logic/format';
import { PageHead, Section, Stat, Chip } from '../components/ui';
import { sum } from '../logic/selectors';

/** Each bank keeps one color: a soft version of its brand color when we know it, otherwise one picked from its name. */
const BANK_COLORS: [RegExp, string][] = [
  [/bank of america|bofa/i, '#F4A9C8'], [/chase/i, '#8FA8E8'], [/capital one/i, '#C9B6F0'], [/schwab/i, '#7CCBD6'],
  [/american express|amex/i, '#8EC3EC'], [/discover/i, '#F6B48F'], [/wells fargo/i, '#EAC86A'], [/citi/i, '#7FB7E6'],
  [/fidelity/i, '#86CFB3'], [/vanguard/i, '#D49A9A'], [/marcus|goldman/i, '#B9A6E0'], [/venmo/i, '#8CC8F0'],
  [/robinhood/i, '#A8D98C'], [/ally/i, '#C9A0DC'], [/sofi/i, '#8FC9E0'], [/apple/i, '#C9C1D3'],
];
function bankColor(name: string): string {
  const known = BANK_COLORS.find(([re]) => re.test(name));
  if (known) return known[1];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

const GROUPS: { type: AccountType; label: string }[] = [
  { type: 'checking', label: 'Cash' },
  { type: 'savings', label: 'Savings' },
  { type: 'credit', label: 'Credit cards' },
  { type: 'investment', label: 'Investments' },
];

/*
 * Banks that use OAuth (BofA, Capital One, Schwab...) can send you to their own site to sign in.
 * On a phone that replaces this page, so the Link session is parked here and picked back up
 * on /plaid-oauth. The link token can only open Link for this app; it's cleared once used.
 */
const PENDING = 'vivs-vault:plaid-pending';
type Pending = { token: string; itemId?: string; at: number };
const savePending = (p: Pending) => localStorage.setItem(PENDING, JSON.stringify(p));
const clearPending = () => localStorage.removeItem(PENDING);
function readPending(): Pending | null {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING) ?? 'null') as Pending | null;
    return p && Date.now() - p.at < 30 * 60 * 1000 ? p : null; // link tokens expire; don't resume stale ones
  } catch { return null; }
}

/** Shown at /plaid-oauth when a bank sends you back: finishes linking, then returns to Accounts. */
export function PlaidOAuthReturn() {
  const { remote } = useVault();
  const [pending] = useState(readPending);
  const [msg, setMsg] = useState('Finishing your bank connection…');
  const home = () => { clearPending(); window.location.replace('/#/accounts'); };

  const onSuccess = useCallback(async (publicToken: string | null) => {
    try {
      if (!pending?.itemId && publicToken) await exchangeToken(publicToken);
      if (pending?.itemId) await remote?.sync();
    } catch (e) { setMsg((e as Error).message); return; }
    home();
  }, [pending, remote]);

  const { open, ready } = usePlaidLink({
    token: pending?.token ?? null,
    receivedRedirectUri: window.location.href,
    onSuccess,
    onExit: home,
  });
  useEffect(() => { if (ready) open(); }, [ready, open]);
  const nothing = !pending || !remote;
  useEffect(() => { if (nothing) { const t = setTimeout(home, 1200); return () => clearTimeout(t); } }, [nothing]);

  return <div className="b-empty"><p className="muted">{nothing ? 'Nothing to finish here.' : msg}</p></div>;
}

/** Opens Plaid Link. With itemId it re-authenticates that bank instead of adding one. */
function PlaidButton({ remote, itemId, label, className, kind = 'bank' }: { remote: Remote; itemId?: string; label: string; className?: string; kind?: 'bank' | 'investments' }) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onSuccess = useCallback(async (publicToken: string | null) => {
    setBusy(true);
    try {
      if (!itemId && publicToken) await exchangeToken(publicToken);
      await (itemId ? remote.sync() : remote.refresh());
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); setToken(null); clearPending(); }
  }, [itemId, remote]);

  const { open, ready } = usePlaidLink({ token, onSuccess, onExit: () => { setToken(null); clearPending(); } });
  useEffect(() => { if (token && ready) open(); }, [token, ready, open]);

  const start = async () => {
    setErr(null);
    setBusy(true);
    try {
      const t = (await linkToken(itemId, kind)).linkToken;
      savePending({ token: t, itemId, at: Date.now() });
      setToken(t);
    }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <button className={className ?? 'btn'} onClick={start} disabled={busy || !remote.plaidConfigured}
        title={remote.plaidConfigured ? undefined : 'Add Plaid keys to the server first'}>{busy ? 'Working…' : label}</button>
      {err && <span className="neg small">{err}</span>}
    </>
  );
}

export function Accounts() {
  const { data, dispatch, remote } = useVault();
  const own = data.accounts.filter((a) => !a.isParent);
  const assets = sum(own.filter((a) => a.balance > 0).map((a) => a.balance));
  const debts = sum(own.filter((a) => a.balance < 0).map((a) => -a.balance));
  const [openItems, setOpenItems] = useState<Set<string>>(new Set());
  const toggleItem = (id: string) => setOpenItems((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const lastSeen = (id: string) => data.transactions.find((t) => t.accountId === id)?.date;

  return (
    <>
      <PageHead title="Accounts" right={remote
        ? <PlaidButton remote={remote} label="Connect an account" />
        : <button className="btn" disabled title="Start the server to connect banks">Connect an account</button>} />
      <div className="stats">
        <Stat label="Net worth" value={money(assets - debts)} />
        <Stat label="Assets" value={money(assets)} />
        <Stat label="Card balances" value={money(debts)} />
      </div>

      {remote && remote.items.length > 0 && (
        <Section title="Bank connections" right={remote.plaidEnv === 'sandbox' ? <Chip tone="muted">Plaid sandbox · test banks</Chip> : undefined}>
          <div className="bank-tiles">
            {remote.items.map((it) => {
              const mine = data.accounts.filter((a) => a.institution === it.institution_name);
              const isOpen = openItems.has(it.item_id);
              const total = sum(mine.filter((a) => !a.isParent).map((a) => a.balance));
              return (
                <div key={it.item_id} className={`bank-tile ${it.status === 'ok' ? '' : 'bad'}`}
                  style={{ '--bank': bankColor(it.institution_name) } as CSSProperties}>
                  <button type="button" className="bank-tile-head" onClick={() => toggleItem(it.item_id)} aria-expanded={isOpen}>
                    <span className="bank-tile-name"><span className="bank-dot" />{it.institution_name}</span>
                    <span className={`bank-tile-bal num ${total < 0 ? 'neg' : ''}`}>{money(total)}</span>
                    <span className="muted small bank-tile-count">
                      <ChevronRight size={14} strokeWidth={2} className={`chev ${isOpen ? 'open' : ''}`} />
                      {mine.length} account{mine.length === 1 ? '' : 's'}
                    </span>
                  </button>
                  {isOpen && (
                    <ul className="bank-tile-accts">
                      {mine.length ? mine.map((a) => (
                        <li key={a.id}>
                          <span className="acct-mark" style={{ background: a.color }} />
                          <span className="bank-acct-name">{a.name} <span className="muted num">··{a.mask}</span></span>
                          <span className={`num ${a.balance < 0 ? 'neg' : ''}`}>{money2(a.balance)}</span>
                        </li>
                      )) : <li className="muted small">No accounts yet. Try Sync now.</li>}
                    </ul>
                  )}
                  <div className="bank-tile-foot">
                    <span className={it.status === 'ok' ? 'muted small' : 'neg small'}>
                      {it.status === 'ok' ? (it.last_synced_at ? `Synced ${new Date(it.last_synced_at).toLocaleDateString()}` : 'Not synced yet')
                        : it.status === 'reauth' ? 'Needs you to sign in again' : `Error: ${it.error ?? 'unknown'}`}
                    </span>
                    <span className="nowrap">
                      {it.status === 'reauth' && <PlaidButton remote={remote} itemId={it.item_id} label="Fix" className="btn small" />}{' '}
                      <button className="linkish small danger" onClick={async () => {
                        if (!confirm(`Disconnect ${it.institution_name}? Its accounts and transactions will be deleted from Viv’s Vault.`)) return;
                        await removeItem(it.item_id);
                        await remote.refresh();
                      }}>Disconnect</button>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {GROUPS.map((g) => {
        const accts = data.accounts.filter((a) => a.type === g.type);
        if (!accts.length) return null;
        return (
          <Section key={g.type} title={g.label} right={<span className="num muted">{money2(sum(accts.filter((a) => !a.isParent).map((a) => a.balance)))}</span>}>
            <table className="plain accts acct-rows">
              <tbody>
                {accts.map((a) => (
                  <tr key={a.id} className={a.isParent ? 'parent' : ''}>
                    <td>
                      <span className="acct-mark" style={{ background: a.color }} />
                      {a.name} <span className="muted num">··{a.mask}</span>
                      {a.isParent && <> <Chip tone="accent">Parents</Chip></>}
                      <div className="muted small acct-row-sub">{a.institution}</div>
                    </td>
                    <td className="muted small">
                      {g.type === 'credit' ? (
                        <label className="parent-toggle">
                          <input type="checkbox" checked={!!a.isParent} onChange={(e) => dispatch({ type: 'updateAccount', id: a.id, patch: { isParent: e.target.checked || undefined } })} />
                          Parents’ card
                        </label>
                      ) : lastSeen(a.id) ? `Last activity ${lastSeen(a.id)}` : ''}
                    </td>
                    <td className={`num right ${a.balance < 0 ? 'neg' : ''}`}>{money2(a.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        );
      })}

      {remote && !data.accounts.length && (
        <p className="muted lede">
          {remote.plaidConfigured
            ? 'No accounts yet. Use Connect an account for your banks, cards and brokerages like Schwab (it brings investment balances along).'
            : 'No accounts yet. Add your Plaid keys to the server’s environment, restart it, then use Connect an account.'}
        </p>
      )}
      {remote?.plaidConfigured && (
        // Plaid hides retirement-only providers from a bank connection, so they get their own small link.
        <p className="muted small retire-link">
          Can’t find your 401(k) provider? <PlaidButton remote={remote} kind="investments" label="Search retirement-only providers" className="linkish small" />
        </p>
      )}
      {remote && <Passkeys />}
      {!remote && (
        <>
          <p className="muted small lede">Demo mode: sample data in this browser. Run the server to sign in and connect real banks.</p>
          <button className="btn ghost danger" onClick={() => confirm('Replace everything with fresh sample data?') && dispatch({ type: 'reset' })}>Reset sample data</button>
        </>
      )}
    </>
  );
}

/** Sign-in devices. Passkeys sync through iCloud Keychain, so one made on your Mac usually works on your iPhone too. */
function Passkeys() {
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<{ code: string; until: number } | null>(null);
  const load = useCallback(() => { listPasskeys().then(setKeys).catch((e) => setMsg((e as Error).message)); }, []);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setMsg(null);
    try { await fn(); load(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const when = (d: string | null) => (d ? new Date(d).toLocaleDateString() : 'never');

  return (
    <Section title="Sign-in" right={
      <span className="head-actions">
        <button className="btn ghost" disabled={busy} onClick={() => run(async () => { const r = await inviteDevice(); setInvite({ code: r.code, until: Date.now() + r.minutes * 60000 }); })}>Add another device</button>
        <button className="btn" disabled={busy} onClick={() => run(addPasskey)}>Add this device</button>
      </span>}>
      {invite && (
        <div className="invite">
          <p>On your other device, open this site, tap <b>New device? Set up Face ID here</b>, and enter your password and this code:</p>
          <p className="invite-code num">{invite.code}</p>
          <p className="muted small">Works once, until {new Date(invite.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. <button className="linkish" onClick={() => setInvite(null)}>Hide</button></p>
        </div>
      )}
      <table className="plain accts">
        <tbody>
          {(keys ?? []).map((k) => (
            <tr key={k.id}>
              <td>{k.label ?? 'Passkey'}{k.backed_up && <span className="muted small"> · synced</span>}</td>
              <td className="muted small">added {when(k.created_at)} · last used {when(k.last_used_at)}</td>
              <td className="right">
                <button className="btn ghost danger" disabled={busy || (keys?.length ?? 0) <= 1}
                  title={(keys?.length ?? 0) <= 1 ? 'You need at least one passkey' : undefined}
                  onClick={() => confirm(`Remove the passkey "${k.label ?? 'Passkey'}"? That device won’t be able to sign in.`) && run(() => removePasskey(k.id))}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {msg && <p className="login-error" role="alert">{msg}</p>}
      <p className="muted small">
        Passkeys need your password too. Lost a device? Remove it here, or run <code>npm run owner:setup</code> to start over.{' '}
        <button className="linkish" disabled={busy} onClick={() => confirm('Sign out on every device, including this one?') && run(logoutEverywhere)}>Sign out everywhere</button>
      </p>
    </Section>
  );
}
