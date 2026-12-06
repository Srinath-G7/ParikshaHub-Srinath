create table if not exists revisions (
  id text primary key,
  publish_at timestamptz not null,
  expected_count integer not null,
  object_key text not null,
  normalization_version text not null,
  notified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists result_rows (
  revision_id text not null references revisions(id),
  candidate_id text not null,
  shift_id text not null,
  raw_marks numeric not null,
  normalized numeric not null,
  wrong_count integer not null,
  rank integer not null,
  changed_questions jsonb not null,
  primary key (revision_id, candidate_id)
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
