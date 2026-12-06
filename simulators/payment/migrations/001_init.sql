create table if not exists charges (
  id text primary key,
  idempotency_key text unique not null,
  amount_paise integer not null,
  currency text not null,
  status text not null,
  reported_status text not null,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  id text primary key,
  fault text not null
);
