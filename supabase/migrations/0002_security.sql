-- Access model:
--   statflow_app     the server's login role: sign-in, the demo and shared reports.
--   statflow_member  no login. The server switches to it (SET LOCAL ROLE) for every query made for a signed-in user,
--                    and row-level security limits it to that person's own rows.
--   anon, authenticated  Supabase's browser roles get nothing here.
do $$ begin
  if not exists (select from pg_roles where rolname = 'statflow_member') then create role statflow_member nologin; end if;
  if not exists (select from pg_roles where rolname = 'statflow_app') then create role statflow_app login noinherit; end if;
end $$;
grant statflow_member to statflow_app;

revoke all on schema statflow, statflow_private from public;
grant usage on schema statflow, statflow_private to statflow_app, statflow_member;

-- Who is asking. Both settings are made by the server, inside the transaction.
create function statflow_private.uid() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;
create function statflow_private.visit() returns text language sql stable set search_path = '' as $$
  select nullif(current_setting('app.session_key', true), '')
$$;

-- Is this workspace the caller's, and may they change it? SECURITY DEFINER, so the policies on results and links do not
-- run the policy on workspaces again.
create function statflow_private.may_read(p_workspace uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from statflow.workspaces w where w.id = p_workspace and w.owner_id = statflow_private.uid()
                   and (w.session_key is null or w.session_key = statflow_private.visit()))
$$;
create function statflow_private.may_write(p_workspace uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from statflow.workspaces w where w.id = p_workspace and w.owner_id = statflow_private.uid()
                   and not w.is_sample and w.session_key is not distinct from statflow_private.visit())
$$;

do $$ declare t text; begin
  foreach t in array array['profiles', 'workspaces', 'analysis_runs', 'shared_reports'] loop
    execute format('alter table statflow.%I enable row level security', t);
    execute format('grant select, insert, update, delete on statflow.%I to statflow_app', t);
    execute format('create policy server_all on statflow.%I for all to statflow_app using (true) with check (true)', t);
  end loop;
end $$;
alter table statflow_private.rate_limits enable row level security;

grant select (id, email, full_name, institution, created_at), update (full_name, institution) on statflow.profiles to statflow_member;
create policy own_read on statflow.profiles for select to statflow_member using (id = (select statflow_private.uid()));
-- The demo account is shared, so a visitor cannot rename it for the next one.
create policy own_update on statflow.profiles for update to statflow_member
  using (id = (select statflow_private.uid()) and (select statflow_private.visit()) is null)
  with check (id = (select statflow_private.uid()));

-- is_sample cannot be set by a member, and a demo visitor has to put their own visit on what they make.
grant select on statflow.workspaces to statflow_member;
grant insert (id, owner_id, title, description, dataset_name, dataset_slug, row_count, variable_schema, cleaning_recipe, session_key) on statflow.workspaces to statflow_member;
grant update (title, description, dataset_name, dataset_slug, row_count, variable_schema, cleaning_recipe), delete on statflow.workspaces to statflow_member;
create policy own_read on statflow.workspaces for select to statflow_member
  using (owner_id = (select statflow_private.uid()) and (session_key is null or session_key = (select statflow_private.visit())));
create policy own_insert on statflow.workspaces for insert to statflow_member
  with check (owner_id = (select statflow_private.uid()) and not is_sample and session_key is not distinct from (select statflow_private.visit()));
create policy own_update on statflow.workspaces for update to statflow_member
  using (owner_id = (select statflow_private.uid()) and not is_sample and session_key is not distinct from (select statflow_private.visit()))
  with check (owner_id = (select statflow_private.uid()) and not is_sample);
create policy own_delete on statflow.workspaces for delete to statflow_member
  using (owner_id = (select statflow_private.uid()) and not is_sample and session_key is not distinct from (select statflow_private.visit()));

-- A result is a record of what was found. It can be deleted, never edited.
grant select, insert, delete on statflow.analysis_runs to statflow_member;
create policy own_read on statflow.analysis_runs for select to statflow_member using (statflow_private.may_read(workspace_id));
create policy own_insert on statflow.analysis_runs for insert to statflow_member with check (statflow_private.may_write(workspace_id));
create policy own_delete on statflow.analysis_runs for delete to statflow_member using (statflow_private.may_write(workspace_id));

grant select, insert, delete on statflow.shared_reports to statflow_member;
grant update (is_active, expires_at) on statflow.shared_reports to statflow_member;
create policy own_read on statflow.shared_reports for select to statflow_member using (statflow_private.may_read(workspace_id));
create policy own_insert on statflow.shared_reports for insert to statflow_member with check (statflow_private.may_write(workspace_id));
create policy own_update on statflow.shared_reports for update to statflow_member using (statflow_private.may_write(workspace_id)) with check (statflow_private.may_write(workspace_id));
create policy own_delete on statflow.shared_reports for delete to statflow_member using (statflow_private.may_write(workspace_id));

-- The report behind a link, or null. Says nothing about whose it is beyond the name on the report.
create function statflow_private.shared_report(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', w.title, 'description', w.description, 'dataset', w.dataset_name, 'rows', w.row_count, 'variables', w.variable_schema, 'recipe', w.cleaning_recipe,
    'author', p.full_name, 'institution', p.institution, 'updated', w.updated_at,
    'runs', coalesce((select jsonb_agg(to_jsonb(r) - 'workspace_id' order by r.created_at) from statflow.analysis_runs r where r.workspace_id = w.id), '[]'))
  from statflow.shared_reports s join statflow.workspaces w on w.id = s.workspace_id join statflow.profiles p on p.id = w.owner_id
  where s.share_token = p_token and s.is_active and (s.expires_at is null or s.expires_at > now())
$$;

-- Counts one hit and says whether the caller is still within the limit.
create function statflow_private.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language sql security definer set search_path = '' as $$
  delete from statflow_private.rate_limits where window_start < now() - interval '1 day';
  insert into statflow_private.rate_limits as r (key, window_start)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits <= p_limit;
$$;

-- Accounts ----------------------------------------------------------------------------------------------------
-- Supabase Auth may be shared with other apps, so there is no sign-up trigger. The profile is made on the first visit.
create function statflow_private.ensure_profile(p_user uuid, p_email text, p_name text) returns void
language sql security definer set search_path = '' as $$
  insert into statflow.profiles (id, email, full_name)
  values (p_user, lower(p_email), left(coalesce(nullif(trim(p_name), ''), split_part(p_email, '@', 1)), 80))
  on conflict (id) do nothing;
$$;

-- Everyone who presses the demo button shares one account. Without this, a visitor could change its password or email
-- and lock out the next one.
create function statflow_private.protect_demo_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'app', '') = 'statflow' and coalesce(old.raw_app_meta_data ->> 'demo', '') = 'true' and (
       new.encrypted_password is distinct from old.encrypted_password
    or new.email              is distinct from old.email
    or coalesce(new.email_change, '') <> ''
    or coalesce(new.phone_change, '') <> '') then
    raise exception 'The demo account cannot be changed';
  end if;
  return new;
end $$;
create trigger statflow_protect_demo_user before update on auth.users
  for each row execute function statflow_private.protect_demo_user();

-- Functions are executable by everyone unless told otherwise.
revoke execute on all functions in schema statflow_private from public;
grant execute on function statflow_private.uid(), statflow_private.visit(), statflow_private.may_read(uuid), statflow_private.may_write(uuid) to statflow_app, statflow_member;
grant execute on function statflow_private.shared_report(text), statflow_private.hit_rate_limit(text, integer, integer), statflow_private.ensure_profile(uuid, text, text) to statflow_app;
grant usage on schema statflow_private to supabase_auth_admin;
grant execute on function statflow_private.protect_demo_user() to supabase_auth_admin;
