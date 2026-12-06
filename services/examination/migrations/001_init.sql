create table if not exists seats (
  id text primary key,
  district text not null,
  centre_id text not null,
  centre_name text not null,
  shift integer not null,
  seat_number integer not null,
  ground_floor boolean not null,
  scribe boolean not null
);

create table if not exists eligible_candidates (
  candidate_id text primary key,
  application_id text not null,
  name text not null,
  date_of_birth text not null,
  preferences jsonb not null,
  needs_ground_floor boolean not null,
  needs_scribe boolean not null,
  applied_at timestamptz not null
);

create table if not exists allocation_runs (
  id text primary key,
  snapshot_key text unique not null,
  status text not null,
  input jsonb not null,
  checksum text,
  result jsonb,
  created_at timestamptz not null default now()
);

create table if not exists seat_allocations (
  candidate_id text primary key,
  seat_id text unique not null,
  run_id text not null
);

create table if not exists run_assignments (
  run_id text not null,
  candidate_id text not null,
  seat_id text not null,
  primary key (run_id, candidate_id),
  unique (run_id, seat_id)
);

create table if not exists admit_cards (
  id text primary key,
  candidate_id text not null,
  version integer not null,
  object_key text not null,
  token text unique not null,
  status text not null,
  centre_name text not null,
  shift integer not null,
  seat_number integer not null,
  seat_id text not null,
  unique (candidate_id, version)
);

create table if not exists admit_crash_log (
  id bigserial primary key,
  candidate_id text not null,
  note text not null,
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
