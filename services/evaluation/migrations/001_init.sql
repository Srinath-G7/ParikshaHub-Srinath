create table if not exists upload_sessions (
  id text primary key,
  batch_id text unique not null,
  logical_key text not null,
  candidate_id text not null,
  shift_id text not null,
  date_of_birth text not null,
  total_parts integer not null,
  expected_checksum text not null,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists upload_parts (
  session_id text not null references upload_sessions(id),
  part_number integer not null,
  checksum text not null,
  byte_size integer not null,
  primary key (session_id, part_number)
);

create table if not exists sheets (
  id text primary key,
  logical_key text unique not null,
  candidate_id text not null,
  shift_id text not null,
  date_of_birth text not null,
  checksum text not null,
  object_key text not null,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists sheet_conflicts (
  id text primary key,
  logical_key text not null,
  existing_checksum text not null,
  incoming_checksum text not null,
  session_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists answer_keys (
  id text primary key,
  shift_id text not null,
  version integer not null,
  status text not null,
  created_at timestamptz not null default now(),
  unique (shift_id, version)
);

create table if not exists answer_key_questions (
  key_id text not null references answer_keys(id),
  number integer not null,
  accepted jsonb not null,
  dropped boolean not null,
  primary key (key_id, number)
);

create table if not exists scores (
  id text primary key,
  sheet_id text not null,
  key_id text not null,
  candidate_id text not null,
  shift_id text not null,
  quarter_points integer not null,
  wrong_count integer not null,
  raw_marks numeric not null,
  normalized numeric,
  rank integer,
  changed_questions jsonb not null default '[]',
  unique (sheet_id, key_id)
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
