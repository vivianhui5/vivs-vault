-- Second factor moves from an authenticator code to a passkey (Face ID / Touch ID).
alter table owner alter column totp_secret_enc drop not null;

-- One-time code printed by `npm run owner:setup`, used once to register the first passkey.
alter table owner add column enroll_hash text;
alter table owner add column enroll_expires_at timestamptz;

-- Passkeys: only public keys are stored. The private key never leaves your device.
create table passkeys (
  id text primary key,
  public_key text not null,
  counter bigint not null default 0,
  transports jsonb,
  device_type text,
  backed_up boolean not null default false,
  label text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

-- Single-use WebAuthn challenges. A sign-in challenge is issued only after the password checks out.
create table webauthn_challenges (
  challenge text primary key,
  kind text not null,
  ip text,
  expires_at timestamptz not null
);
