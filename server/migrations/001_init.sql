-- The one person allowed in. A single row, enforced by the check.
create table owner (
  id int primary key default 1 check (id = 1),
  password_hash text not null,
  totp_secret_enc text not null,
  totp_last_step bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Only a SHA-256 of each session token is stored; the token itself lives in an HttpOnly cookie.
create table sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ip text,
  user_agent text
);

-- Failed sign-ins, for rate limiting.
create table auth_failures (
  id bigserial primary key,
  ip text not null,
  at timestamptz not null default now()
);
create index auth_failures_at on auth_failures (at);

-- Security-relevant events: sign-ins, bank links, syncs, removals.
create table audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  event text not null,
  ip text,
  detail jsonb
);

-- One row per bank login linked through Plaid. The access token is AES-256-GCM encrypted.
create table plaid_items (
  item_id text primary key,
  institution_id text,
  institution_name text not null,
  access_token_enc text not null,
  cursor text,
  status text not null default 'ok',
  error text,
  created_at timestamptz not null default now(),
  last_synced_at timestamptz
);

create table accounts (
  id text primary key,
  item_id text references plaid_items (item_id) on delete cascade,
  institution text not null,
  name text not null,
  official_name text,
  mask text,
  type text not null,
  subtype text,
  balance numeric,
  available numeric,
  currency text,
  is_parent boolean not null default false,
  color text,
  updated_at timestamptz not null default now()
);

-- Bank facts in columns; everything you edit (category, split, notes, locks...) in data.
create table transactions (
  id text primary key,
  account_id text not null references accounts (id) on delete cascade,
  date date not null,
  raw_name text not null,
  merchant_name text,
  amount numeric not null,
  pending boolean not null default false,
  plaid_category text,
  data jsonb not null default '{}',
  removed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index transactions_date on transactions (date desc);
create index transactions_account on transactions (account_id);

-- Categories, rules and preferences, each stored as one JSON document.
create table app_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
