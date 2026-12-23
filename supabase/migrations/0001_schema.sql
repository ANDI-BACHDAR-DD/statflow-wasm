-- StatFlow lives in its own two schemas, so it can share a Supabase project with other apps.
--   statflow          what the app reads and writes
--   statflow_private  helpers and server-only data
--
-- Rows of a dataset never come here. A workspace holds the codebook, the cleaning recipe and finished results; the data
-- itself stays in the browser that opened it. The size limits below make a mistake visible: a table of raw rows does not fit.
create schema statflow;
create schema statflow_private;

create table statflow.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  email          text not null,
  full_name      text not null check (length(full_name) between 1 and 80),
  institution    text check (length(institution) between 2 and 120),
  demo_seeded_at timestamptz,
  created_at     timestamptz not null default now()
);

create table statflow.workspaces (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references statflow.profiles (id) on delete cascade,
  title           text not null check (length(title) between 2 and 120),
  description     text check (length(description) <= 600),
  dataset_name    text not null check (length(dataset_name) between 1 and 200),
  -- Set when the workspace uses one of the built-in datasets, which the browser can load again by itself.
  dataset_slug    text check (dataset_slug ~ '^[a-z0-9-]{2,60}$'),
  row_count       integer not null check (row_count >= 0),
  -- [{ name, label, type, scale, summary, ... }], one entry per column.
  variable_schema jsonb not null check (jsonb_typeof(variable_schema) = 'array' and octet_length(variable_schema::text) <= 524288),
  -- Ordered cleaning steps. They describe what to do to the data and contain none of it.
  cleaning_recipe jsonb not null default '[]' check (jsonb_typeof(cleaning_recipe) = 'array' and octet_length(cleaning_recipe::text) <= 131072),
  -- The prepared workspaces of the demo account, which visitors may read but not change.
  is_sample       boolean not null default false,
  -- Which visitor of the shared demo account made this. Null for everyone else.
  session_key     text check (length(session_key) between 1 and 80),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (not (is_sample and session_key is not null))
);
create index on statflow.workspaces (owner_id, updated_at desc);

create table statflow.analysis_runs (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references statflow.workspaces (id) on delete cascade,
  test_type           text not null check (test_type ~ '^[A-Z][A-Z0-9_]{2,59}$'),
  title               text not null check (length(title) between 2 and 160),
  parameters          jsonb not null default '{}' check (jsonb_typeof(parameters) = 'object' and octet_length(parameters::text) <= 65536),
  assumption_checks   jsonb not null default '[]' check (jsonb_typeof(assumption_checks) = 'array' and octet_length(assumption_checks::text) <= 65536),
  statistical_results jsonb not null check (jsonb_typeof(statistical_results) = 'object' and octet_length(statistical_results::text) <= 524288),
  apa_narrative_en    text not null default '' check (length(apa_narrative_en) <= 8000),
  apa_narrative_id    text not null default '' check (length(apa_narrative_id) <= 8000),
  latex_table         text not null default '' check (length(latex_table) <= 40000),
  reproducible_python text not null default '' check (length(reproducible_python) <= 40000),
  reproducible_r      text not null default '' check (length(reproducible_r) <= 40000),
  created_at          timestamptz not null default now()
);
create index on statflow.analysis_runs (workspace_id, created_at desc);

create table statflow.shared_reports (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references statflow.workspaces (id) on delete cascade,
  -- Whoever has the link can read the report, so the token has to be impossible to guess: 32 characters are 192 bits.
  share_token  text not null unique check (share_token ~ '^[A-Za-z0-9_-]{32,64}$'),
  is_active    boolean not null default true,
  expires_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index on statflow.shared_reports (workspace_id);

create table statflow_private.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 1,
  primary key (key, window_start)
);

create function statflow_private.touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger touch before update on statflow.workspaces for each row execute function statflow_private.touch();

-- A new result makes its workspace the most recent one.
create function statflow_private.touch_workspace() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update statflow.workspaces set updated_at = now() where id = new.workspace_id;
  return null;
end $$;
create trigger touch_workspace after insert on statflow.analysis_runs for each row execute function statflow_private.touch_workspace();
