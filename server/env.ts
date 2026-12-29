// Reads configuration from the environment (or a local .env that git ignores)
// and refuses to start with anything unsafe. Secrets never get a default.
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

const prod = process.env.NODE_ENV === 'production';

function fail(msg: string): never {
  console.error(`\n✋ Config problem: ${msg}\n   See .env.example.\n`);
  process.exit(1);
}

const keyB64 = process.env.ENCRYPTION_KEY ?? '';
const key = Buffer.from(keyB64, 'base64');
if (key.length !== 32) fail('ENCRYPTION_KEY must be 32 random bytes, base64-encoded. Run `npm run gen-secret`.');

const origin = process.env.APP_ORIGIN ?? (prod ? '' : 'http://localhost:5179');
if (!origin) fail('APP_ORIGIN is required in production (the https URL you open the app at).');
if (prod && !origin.startsWith('https://')) fail('APP_ORIGIN must be https in production.');

const databaseUrl = process.env.DATABASE_URL ?? '';
if (prod && !databaseUrl) fail('DATABASE_URL is required in production.');

const plaidEnv = (process.env.PLAID_ENV ?? 'sandbox') as 'sandbox' | 'production';
if (!['sandbox', 'production'].includes(plaidEnv)) fail('PLAID_ENV must be sandbox or production.');

// Optional: where banks that use OAuth (Bank of America, Capital One, Schwab...) send you back
// after you sign in on their site. Needed on phones. Must be registered in the Plaid dashboard.
const redirectUri = (process.env.PLAID_REDIRECT_URI ?? '').trim();
if (redirectUri) {
  const want = `${origin.replace(/\/$/, '')}/plaid-oauth`;
  if (redirectUri !== want) fail(`PLAID_REDIRECT_URI must be exactly ${want} (your APP_ORIGIN + /plaid-oauth).`);
  if (plaidEnv === 'production' && !redirectUri.startsWith('https://')) fail('PLAID_REDIRECT_URI must be https with production Plaid keys.');
}

export const env = {
  prod,
  port: Number(process.env.PORT ?? 8787),
  origin: origin.replace(/\/$/, ''),
  databaseUrl,
  encryptionKey: key,
  plaid: {
    clientId: process.env.PLAID_CLIENT_ID ?? '',
    secret: process.env.PLAID_SECRET ?? '',
    env: plaidEnv,
    redirectUri,
    get configured() { return !!(this.clientId && this.secret); },
  },
} as const;
