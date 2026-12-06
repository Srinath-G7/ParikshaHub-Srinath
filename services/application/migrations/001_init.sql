create table if not exists users (
  id text primary key,
  email text unique not null,
  password_hash text not null,
  role text not null,
  name text not null,
  date_of_birth date,
  created_at timestamptz not null default now()
);

create table if not exists applications (
  id text primary key,
  candidate_id text not null references users(id),
  status text not null,
  preferences jsonb not null,
  needs_ground_floor boolean not null default false,
  needs_scribe boolean not null default false,
  fee_paise integer not null,
  waiver_code text,
  created_at timestamptz not null default now()
);

create table if not exists payments (
  id text primary key,
  application_id text unique not null references applications(id),
  idempotency_key text unique not null,
  amount_paise integer not null,
  currency text not null,
  status text not null,
  provider_charge_id text,
  eligible_emitted boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists payment_attempts (
  id text primary key,
  payment_id text not null references payments(id),
  kind text not null,
  detail jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists outbox (
  id text primary key,
  type text not null,
  envelope jsonb not null,
  created_at timestamptz not null,
  published_at timestamptz
);

create table if not exists inbox (
  event_id text primary key,
  processed_at timestamptz not null
);
