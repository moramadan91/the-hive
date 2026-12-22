-- First Supabase migration for The Hive (implements docs/architecture/database.md).
-- Not applied to any Supabase project yet.
-- Cloud tables only. No raw secrets, no provider credential column, no local paths.
-- Text limits and enum values follow docs/api/contracts.md (titles 200, descriptions
-- 20000, summaries 4000, log excerpts 8000). No extensions beyond Supabase defaults
-- (gen_random_uuid() is built into Postgres 13+).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  platform text not null check (platform in ('macos', 'windows', 'ios', 'android')),
  public_key text not null check (public_key ~ '^(?:[A-Za-z0-9+/]{43}=)$'),
  device_capabilities jsonb not null default '{}'::jsonb check (jsonb_typeof(device_capabilities) = 'object'),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid not null,
  session_id uuid not null unique,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade,
  unique (id, user_id)
);

create table public.device_pairings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  desktop_device_id uuid not null,
  mobile_device_id uuid,
  mobile_public_key text check (mobile_public_key is null or mobile_public_key ~ '^(?:[A-Za-z0-9+/]{43}=)$'),
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  proof text check (proof is null or char_length(proof) = 44),
  status text not null default 'pending' check (status in ('pending', 'claimed', 'confirmed', 'rejected', 'closed', 'expired')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  expires_at timestamptz not null,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (desktop_device_id, user_id) references public.devices (id, user_id) on delete cascade,
  unique (id, user_id)
);
-- Composite FK for the mobile side cannot be declared inline above because
-- mobile_device_id is nullable; Postgres still enforces a nullable composite FK.
alter table public.device_pairings
  add constraint device_pairings_mobile_fk
  foreign key (mobile_device_id, user_id) references public.devices (id, user_id) on delete cascade;

create table public.device_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  mobile_device_id uuid not null,
  desktop_device_id uuid not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (mobile_device_id, user_id) references public.devices (id, user_id) on delete cascade,
  foreign key (desktop_device_id, user_id) references public.devices (id, user_id) on delete cascade,
  unique (mobile_device_id, desktop_device_id),
  check (mobile_device_id <> desktop_device_id)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.project_devices (
  project_id uuid not null,
  device_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, device_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade
);

create table public.provider_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid not null,
  provider_id text not null check (provider_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  account_label text not null check (char_length(account_label) <= 200),
  method text not null check (method in ('cli_login', 'subscription_oauth', 'coding_plan_key', 'api_key', 'cloud_project', 'local_endpoint')),
  runtime_kind text not null check (runtime_kind in ('first_party_cli', 'third_party_agent', 'direct_api', 'local_model')),
  runtime_version text check (runtime_version is null or char_length(runtime_version) <= 200),
  enabled boolean not null default true,
  enabled_roles jsonb not null default '[]'::jsonb check (jsonb_typeof(enabled_roles) = 'array'),
  billing jsonb not null default '{}'::jsonb check (jsonb_typeof(billing) = 'object'),
  terms jsonb not null default '{}'::jsonb check (jsonb_typeof(terms) = 'object'),
  auth_state text not null default 'unknown' check (auth_state in ('not_connected', 'connected', 'expired', 'revoked', 'disconnected', 'unknown')),
  entitlement text not null default 'unverified' check (entitlement in ('verified', 'unverified', 'action_required')),
  availability jsonb not null default '{}'::jsonb check (jsonb_typeof(availability) = 'object'),
  usage_visibility text not null default 'unavailable' check (usage_visibility in ('official_api', 'official_cli', 'user_entered', 'unavailable')),
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade,
  unique (id, user_id)
);

create table public.provider_usage_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid not null,
  connection_id uuid not null,
  kind text not null check (kind in ('subscription_quota', 'api_billing', 'rate_limit', 'hive_observed')),
  source text not null check (source in ('provider_api', 'provider_cli', 'user_entered', 'hive_observed', 'unavailable')),
  confidence text not null check (confidence in ('verified', 'reported', 'estimated', 'unavailable')),
  used_percent numeric check (used_percent is null or (used_percent >= 0 and used_percent <= 100)),
  resets_at timestamptz,
  amount_micros bigint check (amount_micros is null or amount_micros >= 0),
  amount_currency text check (amount_currency is null or amount_currency ~ '^[A-Z]{3}$'),
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade,
  foreign key (connection_id, user_id) references public.provider_connections (id, user_id) on delete cascade,
  check ((amount_micros is null) = (amount_currency is null)),
  check (source <> 'unavailable' or (used_percent is null and resets_at is null and amount_micros is null)),
  check (source <> 'hive_observed' or confidence = 'estimated')
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 20000),
  acceptance_criteria jsonb not null check (jsonb_typeof(acceptance_criteria) = 'array' and jsonb_array_length(acceptance_criteria) between 1 and 50),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PLANNED', 'WAITING_APPROVAL', 'QUEUED', 'PREPARING_WORKSPACE', 'RUNNING', 'NEEDS_INPUT', 'BLOCKED', 'VERIFYING', 'REVIEW_REQUIRED', 'FAILED', 'COMPLETED', 'CANCELLED')),
  blocked_reason text check (blocked_reason is null or blocked_reason in ('user_paused', 'dependency', 'quota', 'no_eligible_worker', 'consent_required', 'device_restarted')),
  pending_approval_id uuid,
  depends_on jsonb not null default '[]'::jsonb check (jsonb_typeof(depends_on) = 'array'),
  policy_level text not null default 'standard' check (policy_level in ('read_only', 'standard', 'elevated', 'critical')),
  created_by_device_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  foreign key (created_by_device_id, user_id) references public.devices (id, user_id) on delete cascade,
  unique (id, user_id),
  unique (id, project_id, user_id),
  check ((status = 'BLOCKED') = (blocked_reason is not null))
);

create table public.task_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid not null,
  attempt integer not null check (attempt >= 1),
  model_entry_id uuid,
  role text not null check (role in ('lead', 'worker', 'reviewer')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  exit_code integer,
  outcome text check (outcome is null or outcome in ('succeeded', 'failed', 'cancelled', 'handed_off')),
  error jsonb check (error is null or jsonb_typeof(error) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade,
  unique (id, user_id)
);

create table public.task_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null,
  task_id uuid not null,
  device_id uuid not null,
  seq integer not null check (seq >= 0),
  event_type text not null check (event_type in ('task_status', 'progress', 'log_excerpt', 'changes', 'verification', 'approval_requested', 'run_assigned')),
  summary text check (summary is null or char_length(summary) <= 4000),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (task_id, project_id, user_id) references public.tasks (id, project_id, user_id) on delete cascade,
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade,
  unique (task_id, seq)
);

create table public.task_artifacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null,
  task_id uuid not null,
  device_id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  kind text not null default 'file' check (char_length(kind) between 1 and 200),
  summary text check (summary is null or char_length(summary) <= 4000),
  created_at timestamptz not null default now(),
  foreign key (task_id, project_id, user_id) references public.tasks (id, project_id, user_id) on delete cascade,
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade
);

create table public.task_approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null,
  task_id uuid not null,
  device_id uuid not null,
  run_id uuid,
  action text not null check (action in ('read_project', 'read_status', 'run_agent', 'write_workspace', 'run_tests', 'install_dependency', 'modify_environment', 'network_command', 'write_outside_worktree', 'enable_paid_billing', 'merge_protected_branch', 'push', 'deploy', 'delete_data', 'access_production')),
  level text not null check (level in ('read_only', 'standard', 'elevated', 'critical')),
  summary text not null check (char_length(summary) between 1 and 4000),
  action_digest text not null check (action_digest ~ '^[a-fA-F0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  decided_at timestamptz,
  foreign key (task_id, project_id, user_id) references public.tasks (id, project_id, user_id) on delete cascade,
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade,
  foreign key (run_id, user_id) references public.task_runs (id, user_id) on delete cascade,
  check (
    (action in ('read_project', 'read_status') and level = 'read_only')
    or (action in ('run_agent', 'write_workspace', 'run_tests') and level = 'standard')
    or (action in ('install_dependency', 'modify_environment', 'network_command', 'write_outside_worktree', 'enable_paid_billing') and level = 'elevated')
    or (action in ('merge_protected_branch', 'push', 'deploy', 'delete_data', 'access_production') and level = 'critical')
  ),
  check (expires_at > created_at)
);

create table public.remote_commands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null unique,
  sender_device_id uuid not null,
  target_device_id uuid not null,
  payload text not null check (octet_length(payload) <= 65536),
  signature text not null check (signature ~ '^(?:[A-Za-z0-9+/]{86}==)$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'duplicate', 'expired')),
  ack_reason text check (ack_reason is null or ack_reason in ('bad_signature', 'unknown_device', 'revoked_device', 'wrong_target', 'unsupported_version', 'invalid_payload', 'project_not_allowed', 'policy_denied', 'stale')),
  ack_task_id uuid,
  ack_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (sender_device_id, user_id) references public.devices (id, user_id) on delete cascade,
  foreign key (target_device_id, user_id) references public.devices (id, user_id) on delete cascade,
  check ((status = 'rejected') = (ack_reason is not null) or status = 'pending'),
  check (status <> 'pending' or ack_at is null)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid,
  kind text not null check (char_length(kind) between 1 and 200),
  title text not null check (char_length(title) <= 200),
  body text check (body is null or char_length(body) <= 4000),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade
);

create table public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid not null,
  token text not null check (char_length(token) between 1 and 4096),
  platform text not null check (platform in ('ios', 'android')),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade,
  unique (device_id, token)
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid,
  event_type text not null check (char_length(event_type) between 1 and 200),
  summary text check (summary is null or char_length(summary) <= 4000),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Indexes (every foreign key and common lookup)
-- ---------------------------------------------------------------------------
create index profiles_user_id_idx on public.profiles (user_id);
create index user_preferences_user_id_idx on public.user_preferences (user_id);
create index devices_user_id_idx on public.devices (user_id);
create index devices_user_revoked_idx on public.devices (user_id, revoked_at);
create index device_sessions_user_id_idx on public.device_sessions (user_id);
create index device_sessions_device_id_idx on public.device_sessions (device_id);
create index device_sessions_session_id_idx on public.device_sessions (session_id);
create index device_pairings_user_id_idx on public.device_pairings (user_id);
create index device_pairings_desktop_idx on public.device_pairings (desktop_device_id);
create index device_pairings_mobile_idx on public.device_pairings (mobile_device_id);
create index device_pairings_status_expires_idx on public.device_pairings (status, expires_at);
create index device_links_user_id_idx on public.device_links (user_id);
create index device_links_mobile_idx on public.device_links (mobile_device_id);
create index device_links_desktop_idx on public.device_links (desktop_device_id);
create index projects_user_id_idx on public.projects (user_id);
create index project_devices_user_id_idx on public.project_devices (user_id);
create index project_devices_device_id_idx on public.project_devices (device_id);
create index project_devices_project_id_idx on public.project_devices (project_id);
create index provider_connections_user_id_idx on public.provider_connections (user_id);
create index provider_connections_device_id_idx on public.provider_connections (device_id);
create index provider_usage_user_id_idx on public.provider_usage_snapshots (user_id);
create index provider_usage_device_id_idx on public.provider_usage_snapshots (device_id);
create index provider_usage_connection_id_idx on public.provider_usage_snapshots (connection_id);
create index provider_usage_captured_idx on public.provider_usage_snapshots (captured_at);
create index tasks_user_id_idx on public.tasks (user_id);
create index tasks_project_id_idx on public.tasks (project_id);
create index tasks_status_idx on public.tasks (status);
create index tasks_created_by_device_idx on public.tasks (created_by_device_id);
create index task_runs_user_id_idx on public.task_runs (user_id);
create index task_runs_task_id_idx on public.task_runs (task_id);
create index task_events_user_id_idx on public.task_events (user_id);
create index task_events_task_id_idx on public.task_events (task_id);
create index task_events_project_id_idx on public.task_events (project_id);
create index task_events_device_id_idx on public.task_events (device_id);
create index task_events_created_idx on public.task_events (created_at);
create index task_artifacts_user_id_idx on public.task_artifacts (user_id);
create index task_artifacts_task_id_idx on public.task_artifacts (task_id);
create index task_artifacts_project_id_idx on public.task_artifacts (project_id);
create index task_artifacts_device_id_idx on public.task_artifacts (device_id);
create index task_approvals_user_id_idx on public.task_approvals (user_id);
create index task_approvals_task_id_idx on public.task_approvals (task_id);
create index task_approvals_project_id_idx on public.task_approvals (project_id);
create index task_approvals_device_id_idx on public.task_approvals (device_id);
create index task_approvals_status_expires_idx on public.task_approvals (status, expires_at);
create index remote_commands_user_id_idx on public.remote_commands (user_id);
create index remote_commands_sender_idx on public.remote_commands (sender_device_id, created_at);
create index remote_commands_target_idx on public.remote_commands (target_device_id, status);
create index remote_commands_request_id_idx on public.remote_commands (request_id);
create index remote_commands_expires_idx on public.remote_commands (expires_at);
create index notifications_user_id_idx on public.notifications (user_id);
create index notifications_device_id_idx on public.notifications (device_id);
create index notifications_created_idx on public.notifications (created_at);
create index notification_preferences_user_id_idx on public.notification_preferences (user_id);
create index push_tokens_user_id_idx on public.push_tokens (user_id);
create index push_tokens_device_id_idx on public.push_tokens (device_id);
create index audit_events_user_id_idx on public.audit_events (user_id);
create index audit_events_device_id_idx on public.audit_events (device_id);
create index audit_events_created_idx on public.audit_events (created_at);

-- ---------------------------------------------------------------------------
-- Auth trigger: a new auth.users row gets its profile and preferences.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id)
  on conflict (user_id) do nothing;
  insert into public.user_preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER so RLS policies never recurse)
-- ---------------------------------------------------------------------------

create or replace function public.current_session_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_raw text;
begin
  v_raw := (select auth.jwt() ->> 'session_id');
  if v_raw is null then
    return null;
  end if;
  begin
    return v_raw::uuid;
  exception when others then
    return null;
  end;
end;
$$;

create or replace function public.current_device_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ds.device_id
  from public.device_sessions ds
  join public.devices d on d.id = ds.device_id and d.user_id = ds.user_id
  where ds.session_id = public.current_session_id()
    and ds.user_id = (select auth.uid())
    and ds.ended_at is null
    and d.revoked_at is null
  limit 1;
$$;

create or replace function public.has_device_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.device_sessions ds
    where ds.session_id = public.current_session_id()
      and ds.user_id = (select auth.uid())
  );
$$;

-- Website: an authenticated session with no device_sessions row at all.
create or replace function public.is_website_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and not public.has_device_session();
$$;

-- A caller may read the owner's rows when it has a live device or is the website.
-- A session bound to a revoked/ended device has a device_sessions row, so it is
-- not a website session, and current_device_id() is null: it reads nothing.
create or replace function public.can_read_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_device_id() is not null or public.is_website_session();
$$;

create or replace function public.current_device_platform()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.platform from public.devices d
  where d.id = public.current_device_id() and d.user_id = (select auth.uid())
  limit 1;
$$;

create or replace function public.is_live_desktop()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_device_platform() in ('macos', 'windows');
$$;

create or replace function public.is_live_phone()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_device_platform() in ('ios', 'android');
$$;

-- Desktop write gate for a project: live desktop linked through project_devices.
create or replace function public.desktop_can_write_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_live_desktop() and exists (
    select 1 from public.project_devices pd
    where pd.project_id = p_project_id
      and pd.device_id = public.current_device_id()
      and pd.user_id = (select auth.uid())
  );
$$;

create or replace function public.desktop_can_write_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task_id and t.user_id = (select auth.uid())
      and public.desktop_can_write_project(t.project_id)
  );
$$;

revoke execute on function public.current_session_id() from public, anon;
revoke execute on function public.current_device_id() from public, anon;
revoke execute on function public.has_device_session() from public, anon;
revoke execute on function public.is_website_session() from public, anon;
revoke execute on function public.can_read_owner() from public, anon;
revoke execute on function public.current_device_platform() from public, anon;
revoke execute on function public.is_live_desktop() from public, anon;
revoke execute on function public.is_live_phone() from public, anon;
revoke execute on function public.desktop_can_write_project(uuid) from public, anon;
revoke execute on function public.desktop_can_write_task(uuid) from public, anon;
grant execute on function public.current_session_id() to authenticated;
grant execute on function public.current_device_id() to authenticated;
grant execute on function public.has_device_session() to authenticated;
grant execute on function public.is_website_session() to authenticated;
grant execute on function public.can_read_owner() to authenticated;
grant execute on function public.current_device_platform() to authenticated;
grant execute on function public.is_live_desktop() to authenticated;
grant execute on function public.is_live_phone() to authenticated;
grant execute on function public.desktop_can_write_project(uuid) to authenticated;
grant execute on function public.desktop_can_write_task(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security: enable and force on every table, no anon grants
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.user_preferences enable row level security;
alter table public.user_preferences force row level security;
alter table public.devices enable row level security;
alter table public.devices force row level security;
alter table public.device_sessions enable row level security;
alter table public.device_sessions force row level security;
alter table public.device_pairings enable row level security;
alter table public.device_pairings force row level security;
alter table public.device_links enable row level security;
alter table public.device_links force row level security;
alter table public.projects enable row level security;
alter table public.projects force row level security;
alter table public.project_devices enable row level security;
alter table public.project_devices force row level security;
alter table public.provider_connections enable row level security;
alter table public.provider_connections force row level security;
alter table public.provider_usage_snapshots enable row level security;
alter table public.provider_usage_snapshots force row level security;
alter table public.tasks enable row level security;
alter table public.tasks force row level security;
alter table public.task_runs enable row level security;
alter table public.task_runs force row level security;
alter table public.task_events enable row level security;
alter table public.task_events force row level security;
alter table public.task_artifacts enable row level security;
alter table public.task_artifacts force row level security;
alter table public.task_approvals enable row level security;
alter table public.task_approvals force row level security;
alter table public.remote_commands enable row level security;
alter table public.remote_commands force row level security;
alter table public.notifications enable row level security;
alter table public.notifications force row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_preferences force row level security;
alter table public.push_tokens enable row level security;
alter table public.push_tokens force row level security;
alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;

revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

-- Explicit minimal grants to authenticated. Functions-only tables get SELECT
-- only (or, for device_pairings, SELECT on non-secret columns only).
grant select, update on public.profiles to authenticated;
grant select, update on public.user_preferences to authenticated;
grant select on public.devices to authenticated;
grant select on public.device_sessions to authenticated;
grant select (id, user_id, desktop_device_id, mobile_device_id, mobile_public_key, status, attempts, expires_at, claimed_at, created_at, updated_at)
  on public.device_pairings to authenticated;
grant select on public.device_links to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, delete on public.project_devices to authenticated;
grant select, insert, update, delete on public.provider_connections to authenticated;
grant select, insert, update, delete on public.provider_usage_snapshots to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update, delete on public.task_runs to authenticated;
grant select, insert on public.task_events to authenticated;
grant select, insert, update, delete on public.task_artifacts to authenticated;
grant select, insert, update, delete on public.task_approvals to authenticated;
grant select on public.remote_commands to authenticated;
grant select on public.notifications to authenticated;
grant select, insert, update on public.notification_preferences to authenticated;
grant select, insert, update on public.push_tokens to authenticated;
grant select on public.audit_events to authenticated;

-- Policies. Every policy pins user_id to (select auth.uid()) so the uid is
-- evaluated once. Read gate: live device or website session (can_read_owner()).

create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) and public.can_read_owner());
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = (select auth.uid()) and public.can_read_owner())
  with check (user_id = (select auth.uid()) and public.can_read_owner());

create policy user_preferences_select on public.user_preferences for select to authenticated
  using (user_id = (select auth.uid()) and public.can_read_owner());
create policy user_preferences_update on public.user_preferences for update to authenticated
  using (user_id = (select auth.uid()) and public.can_read_owner())
  with check (user_id = (select auth.uid()) and public.can_read_owner());

-- devices / device_sessions / device_pairings / device_links / remote_commands /
-- notifications / audit_events: no client write policies (functions only).
create policy devices_select on public.devices for select to authenticated
  using (user_id = (select auth.uid()) and public.can_read_owner());
create policy device_sessions_select on public.device_sessions for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy device_pairings_select on public.device_pairings for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null
    and (desktop_device_id = public.current_device_id() or mobile_device_id = public.current_device_id()));
create policy device_links_select on public.device_links for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null
    and (mobile_device_id = public.current_device_id() or desktop_device_id = public.current_device_id()));

create policy projects_select on public.projects for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
-- Bootstrap: any live desktop of the owner may create a new project.
create policy projects_insert on public.projects for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_live_desktop());
create policy projects_update on public.projects for update to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_project(id))
  with check (user_id = (select auth.uid()) and public.desktop_can_write_project(id));
create policy projects_delete on public.projects for delete to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_project(id));

create policy project_devices_select on public.project_devices for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
-- Bootstrap/link: a live desktop links itself to a project of the same owner.
create policy project_devices_insert on public.project_devices for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id());
create policy project_devices_delete on public.project_devices for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id());

create policy provider_connections_select on public.provider_connections for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy provider_connections_insert on public.provider_connections for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id());
create policy provider_connections_update on public.provider_connections for update to authenticated
  using (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id())
  with check (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id());
create policy provider_connections_delete on public.provider_connections for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id());

create policy provider_usage_select on public.provider_usage_snapshots for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy provider_usage_insert on public.provider_usage_snapshots for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id());
create policy provider_usage_update on public.provider_usage_snapshots for update to authenticated
  using (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id())
  with check (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id());
create policy provider_usage_delete on public.provider_usage_snapshots for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_live_desktop()
    and device_id = public.current_device_id());

-- tasks and children: desktops write only projects linked to them; phones read.
create policy tasks_select on public.tasks for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy tasks_insert on public.tasks for insert to authenticated
  with check (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id)
    and created_by_device_id = public.current_device_id());
create policy tasks_update on public.tasks for update to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id))
  with check (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id));
create policy tasks_delete on public.tasks for delete to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id));

create policy task_runs_select on public.task_runs for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy task_runs_insert on public.task_runs for insert to authenticated
  with check (user_id = (select auth.uid()) and public.desktop_can_write_task(task_id));
create policy task_runs_update on public.task_runs for update to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_task(task_id))
  with check (user_id = (select auth.uid()) and public.desktop_can_write_task(task_id));
create policy task_runs_delete on public.task_runs for delete to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_task(task_id));

create policy task_events_select on public.task_events for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy task_events_insert on public.task_events for insert to authenticated
  with check (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id)
    and device_id = public.current_device_id());

create policy task_artifacts_select on public.task_artifacts for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy task_artifacts_insert on public.task_artifacts for insert to authenticated
  with check (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id)
    and device_id = public.current_device_id());
create policy task_artifacts_update on public.task_artifacts for update to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id))
  with check (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id));
create policy task_artifacts_delete on public.task_artifacts for delete to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id));

create policy task_approvals_select on public.task_approvals for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy task_approvals_insert on public.task_approvals for insert to authenticated
  with check (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id)
    and device_id = public.current_device_id());
create policy task_approvals_update on public.task_approvals for update to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id))
  with check (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id));
create policy task_approvals_delete on public.task_approvals for delete to authenticated
  using (user_id = (select auth.uid()) and public.desktop_can_write_project(project_id));

create policy remote_commands_select on public.remote_commands for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null
    and (sender_device_id = public.current_device_id() or target_device_id = public.current_device_id()));

create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null
    and (device_id is null or device_id = public.current_device_id()));

create policy notification_preferences_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()) and public.can_read_owner());
create policy notification_preferences_insert on public.notification_preferences for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_read_owner());
create policy notification_preferences_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid()) and public.can_read_owner())
  with check (user_id = (select auth.uid()) and public.can_read_owner());

create policy push_tokens_select on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()) and public.current_device_id() is not null);
create policy push_tokens_insert on public.push_tokens for insert to authenticated
  with check (user_id = (select auth.uid()) and public.current_device_id() is not null
    and device_id = public.current_device_id());
create policy push_tokens_update on public.push_tokens for update to authenticated
  using (user_id = (select auth.uid()) and device_id = public.current_device_id())
  with check (user_id = (select auth.uid()) and device_id = public.current_device_id());

create policy audit_events_select on public.audit_events for select to authenticated
  using (user_id = (select auth.uid()) and public.can_read_owner());

-- ---------------------------------------------------------------------------
-- Functions (all SECURITY DEFINER, search_path = '', EXECUTE revoked from
-- public and anon, granted to authenticated; each checks auth.uid() itself)
-- ---------------------------------------------------------------------------

create or replace function public.register_device(name text, platform text, public_key text, capabilities jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session uuid := public.current_session_id();
  v_device_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_session is null then raise exception 'missing session_id claim'; end if;
  if register_device.name is null or char_length(register_device.name) not between 1 and 200 then raise exception 'invalid device name'; end if;
  if register_device.platform not in ('macos', 'windows', 'ios', 'android') then raise exception 'invalid platform'; end if;
  if register_device.public_key is null or register_device.public_key !~ '^(?:[A-Za-z0-9+/]{43}=)$' then raise exception 'invalid public key'; end if;
  if exists (select 1 from public.device_sessions ds where ds.session_id = v_session) then
    raise exception 'session already bound to a device';
  end if;
  insert into public.devices (user_id, name, platform, public_key, device_capabilities, last_seen_at)
  values (v_uid, register_device.name, register_device.platform, register_device.public_key, coalesce(register_device.capabilities, '{}'::jsonb), pg_catalog.now())
  returning id into v_device_id;
  insert into public.device_sessions (user_id, device_id, session_id)
  values (v_uid, v_device_id, v_session);
  insert into public.audit_events (user_id, device_id, event_type, summary)
  values (v_uid, v_device_id, 'device_registered', 'Device registered');
  return v_device_id;
end;
$$;

create or replace function public.create_pairing(secret_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_device uuid := public.current_device_id();
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_live_desktop() then raise exception 'desktop only'; end if;
  if create_pairing.secret_hash is null or create_pairing.secret_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid secret hash'; end if;
  insert into public.device_pairings (user_id, desktop_device_id, secret_hash, status, expires_at)
  values (v_uid, v_device, create_pairing.secret_hash, 'pending', pg_catalog.now() + interval '5 minutes')
  returning id into v_id;
  return v_id;
end;
$$;

-- Returns a status instead of raising on a wrong secret, so the incremented
-- attempts counter commits (an exception would roll it back).
create or replace function public.claim_pairing(pairing_id uuid, secret_hash text, proof text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_device uuid := public.current_device_id();
  v_row public.device_pairings%rowtype;
  v_attempts integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_live_phone() then raise exception 'phone only'; end if;
  if claim_pairing.proof is null or char_length(claim_pairing.proof) <> 44 then raise exception 'invalid proof'; end if;
  if claim_pairing.secret_hash is null or claim_pairing.secret_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid secret hash'; end if;
  select * into v_row from public.device_pairings p
  where p.id = claim_pairing.pairing_id and p.user_id = v_uid
  for update;
  if not found then return 'not_found'; end if;
  if v_row.status = 'expired' or v_row.expires_at <= pg_catalog.now() then
    update public.device_pairings p set status = 'expired', updated_at = pg_catalog.now() where p.id = claim_pairing.pairing_id;
    return 'expired';
  end if;
  if v_row.status <> 'pending' then return 'already_used'; end if;
  if v_row.attempts >= 5 then return 'closed'; end if;
  if claim_pairing.secret_hash is null or claim_pairing.secret_hash <> v_row.secret_hash then
    v_attempts := v_row.attempts + 1;
    update public.device_pairings p
    set attempts = v_attempts,
        status = case when v_attempts >= 5 then 'closed' else p.status end,
        updated_at = pg_catalog.now()
    where p.id = claim_pairing.pairing_id;
    if v_attempts >= 5 then return 'closed'; end if;
    return 'invalid_secret';
  end if;
  update public.device_pairings p
  set mobile_device_id = v_device,
      mobile_public_key = (select d.public_key from public.devices d where d.id = v_device),
      proof = claim_pairing.proof,
      status = 'claimed', claimed_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where p.id = claim_pairing.pairing_id;
  return 'claimed';
end;
$$;

create or replace function public.confirm_pairing(pairing_id uuid, accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_device uuid := public.current_device_id();
  v_row public.device_pairings%rowtype;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_live_desktop() then raise exception 'desktop only'; end if;
  select * into v_row from public.device_pairings p
  where p.id = confirm_pairing.pairing_id and p.user_id = v_uid
  for update;
  if not found then raise exception 'pairing not found'; end if;
  if v_row.desktop_device_id <> v_device then raise exception 'not the offering desktop'; end if;
  if v_row.status = 'expired' or v_row.expires_at <= pg_catalog.now() then
    update public.device_pairings set status = 'expired', updated_at = pg_catalog.now() where id = confirm_pairing.pairing_id;
    return 'expired';
  end if;
  if v_row.status <> 'claimed' then raise exception 'pairing is not claimed'; end if;
  if confirm_pairing.accept then
    insert into public.device_links (user_id, mobile_device_id, desktop_device_id)
    values (v_uid, v_row.mobile_device_id, v_row.desktop_device_id)
    on conflict (mobile_device_id, desktop_device_id)
      do update set revoked_at = null;
    update public.device_pairings set status = 'confirmed', updated_at = pg_catalog.now() where id = confirm_pairing.pairing_id;
    return 'confirmed';
  else
    update public.device_pairings set status = 'rejected', updated_at = pg_catalog.now() where id = confirm_pairing.pairing_id;
    return 'rejected';
  end if;
end;
$$;

create or replace function public.revoke_device(device_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- Any session of the owner may revoke, including a website session and
  -- including the device itself: ownership is the only gate here.
  perform 1 from public.devices d
  where d.id = revoke_device.device_id and d.user_id = v_uid
  order by d.id
  for update;
  if not found then
    raise exception 'device not found';
  end if;
  perform 1 from public.device_links dl
  where dl.user_id = v_uid
    and (dl.mobile_device_id = revoke_device.device_id or dl.desktop_device_id = revoke_device.device_id)
  order by dl.id
  for update;
  update public.devices d set revoked_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where d.id = revoke_device.device_id and d.user_id = v_uid and d.revoked_at is null;
  update public.device_links dl set revoked_at = pg_catalog.now()
  where dl.user_id = v_uid and dl.revoked_at is null
    and (dl.mobile_device_id = revoke_device.device_id or dl.desktop_device_id = revoke_device.device_id);
  update public.device_sessions ds set ended_at = pg_catalog.now()
  where ds.user_id = v_uid and ds.device_id = revoke_device.device_id and ds.ended_at is null;
  update public.remote_commands rc set status = 'expired', ack_at = pg_catalog.now()
  where rc.user_id = v_uid and rc.status = 'pending'
    and (rc.sender_device_id = revoke_device.device_id or rc.target_device_id = revoke_device.device_id);
  insert into public.audit_events (user_id, device_id, event_type, summary)
  values (v_uid, revoke_device.device_id, 'device_revoked', 'Device revoked');
  return 'revoked';
end;
$$;

-- The cloud does not verify the Ed25519 signature; the desktop does. This
-- function checks identity, link, size, expiry and rate only.
create or replace function public.submit_command(target_device_id uuid, payload text, signature text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_sender uuid := public.current_device_id();
  v_payload jsonb;
  v_request_id uuid;
  v_payload_sender uuid;
  v_payload_target uuid;
  v_issued timestamptz;
  v_expires timestamptz;
  v_recent integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_sender is null then raise exception 'no live device'; end if;
  if not public.is_live_phone() then raise exception 'phone only'; end if;
  if submit_command.payload is null or pg_catalog.octet_length(submit_command.payload) > 65536 then raise exception 'payload too large'; end if;
  if submit_command.signature is null or submit_command.signature !~ '^(?:[A-Za-z0-9+/]{86}==)$' then raise exception 'invalid signature'; end if;
  begin
    v_payload := submit_command.payload::jsonb;
  exception when others then
    raise exception 'invalid payload';
  end;
  begin
    v_request_id := (v_payload ->> 'request_id')::uuid;
    v_payload_sender := (v_payload ->> 'sender_device_id')::uuid;
    v_payload_target := (v_payload ->> 'target_device_id')::uuid;
    v_issued := (v_payload ->> 'issued_at')::timestamptz;
    v_expires := (v_payload ->> 'expires_at')::timestamptz;
  exception when others then
    raise exception 'invalid payload ids or timestamps';
  end;
  if v_request_id is null or v_payload_sender is null or v_payload_target is null
     or v_issued is null or v_expires is null then
    raise exception 'invalid payload ids or timestamps';
  end if;
  if v_issued > pg_catalog.now() + interval '2 minutes' then raise exception 'command issued in the future'; end if;
  if v_payload_sender <> v_sender then raise exception 'sender mismatch'; end if;
  if v_payload_target <> submit_command.target_device_id then raise exception 'target mismatch'; end if;
  if v_expires <= v_issued or v_expires > v_issued + interval '24 hours' then
    raise exception 'invalid command expiry';
  end if;
  if v_expires <= pg_catalog.now() then raise exception 'command expired'; end if;
  if v_expires > pg_catalog.now() + interval '24 hours' then raise exception 'command expiry too far in the future'; end if;
  perform 1 from public.devices d
  where d.id in (v_sender, submit_command.target_device_id) and d.user_id = v_uid
  order by d.id
  for update;
  perform 1 from public.device_links l
  where l.user_id = v_uid and l.mobile_device_id = v_sender
    and l.desktop_device_id = submit_command.target_device_id
  order by l.id
  for update;
  if not exists (
    select 1 from public.devices d
    where d.id = submit_command.target_device_id and d.user_id = v_uid and d.revoked_at is null
  ) then raise exception 'unknown or revoked target'; end if;
  if not exists (
    select 1 from public.device_links l
    where l.user_id = v_uid and l.mobile_device_id = v_sender
      and l.desktop_device_id = submit_command.target_device_id and l.revoked_at is null
  ) then raise exception 'no live link to target'; end if;
  select pg_catalog.count(*) into v_recent from public.remote_commands rc
  where rc.sender_device_id = v_sender and rc.created_at > pg_catalog.now() - interval '1 minute';
  if v_recent >= 30 then raise exception 'rate limit exceeded'; end if;
  if exists (select 1 from public.remote_commands rc where rc.request_id = v_request_id) then
    raise exception 'duplicate request_id';
  end if;
  insert into public.remote_commands (user_id, request_id, sender_device_id, target_device_id, payload, signature, status, expires_at)
  values (v_uid, v_request_id, v_sender, submit_command.target_device_id, submit_command.payload, submit_command.signature, 'pending', v_expires);
  return v_request_id;
end;
$$;

-- One way: once ack_at is set the final status never changes.
create or replace function public.ack_command(request_id uuid, status text, reason text, task_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_device uuid := public.current_device_id();
  v_row public.remote_commands%rowtype;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_device is null then raise exception 'no live device'; end if;
  if ack_command.status not in ('accepted', 'rejected', 'duplicate', 'expired') then raise exception 'invalid ack status'; end if;
  if ack_command.status = 'rejected' and ack_command.reason is null then raise exception 'rejected requires a reason'; end if;
  if ack_command.status <> 'rejected' and ack_command.reason is not null then raise exception 'only rejected carries a reason'; end if;
  if ack_command.reason is not null and ack_command.reason not in ('bad_signature', 'unknown_device', 'revoked_device', 'wrong_target', 'unsupported_version', 'invalid_payload', 'project_not_allowed', 'policy_denied', 'stale') then
    raise exception 'invalid ack reason';
  end if;
  select * into v_row from public.remote_commands rc
  where rc.request_id = ack_command.request_id and rc.user_id = v_uid
  for update;
  if not found then raise exception 'command not found'; end if;
  if v_row.target_device_id <> v_device then raise exception 'target only'; end if;
  if v_row.ack_at is not null then raise exception 'command already acknowledged'; end if;
  update public.remote_commands rc
  set status = ack_command.status, ack_reason = ack_command.reason, ack_task_id = ack_command.task_id, ack_at = pg_catalog.now()
  where rc.id = v_row.id;
  return ack_command.status;
end;
$$;

create or replace function public.record_heartbeat()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_device uuid := public.current_device_id();
  v_at timestamptz := pg_catalog.now();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_device is null then raise exception 'no live device'; end if;
  update public.devices d set last_seen_at = v_at, updated_at = v_at
  where d.id = v_device and d.user_id = v_uid;
  return v_at;
end;
$$;

revoke execute on function public.register_device(text, text, text, jsonb) from public, anon;
revoke execute on function public.create_pairing(text) from public, anon;
revoke execute on function public.claim_pairing(uuid, text, text) from public, anon;
revoke execute on function public.confirm_pairing(uuid, boolean) from public, anon;
revoke execute on function public.revoke_device(uuid) from public, anon;
revoke execute on function public.submit_command(uuid, text, text) from public, anon;
revoke execute on function public.ack_command(uuid, text, text, uuid) from public, anon;
revoke execute on function public.record_heartbeat() from public, anon;
grant execute on function public.register_device(text, text, text, jsonb) to authenticated;
grant execute on function public.create_pairing(text) to authenticated;
grant execute on function public.claim_pairing(uuid, text, text) to authenticated;
grant execute on function public.confirm_pairing(uuid, boolean) to authenticated;
grant execute on function public.revoke_device(uuid) to authenticated;
grant execute on function public.submit_command(uuid, text, text) to authenticated;
grant execute on function public.ack_command(uuid, text, text, uuid) to authenticated;
grant execute on function public.record_heartbeat() to authenticated;

-- SUPABASE ONLY
-- Everything below this line targets Supabase Realtime (schema realtime) and
-- is skipped by the PGlite test, which loads the SQL only up to this marker.
-- Private channel topic "device:<desktop id>": that desktop, and phones with
-- a live link to it, may listen; only that desktop may send. The topic is
-- compared as text (never cast to uuid), so a malformed topic cannot raise.
create policy "device channel select" on realtime.messages
  for select to authenticated
  using (
    (select public.current_device_id()) is not null
    and (
      (select realtime.topic()) = 'device:' || (select public.current_device_id())::text
      or exists (
        select 1 from public.device_links l
        join public.devices desk on desk.id = l.desktop_device_id and desk.user_id = l.user_id
        where l.user_id = (select auth.uid())
          and l.mobile_device_id = (select public.current_device_id())
          and l.revoked_at is null
          and desk.revoked_at is null
          and (select realtime.topic()) = 'device:' || desk.id::text
      )
    )
  );
create policy "device channel insert" on realtime.messages
  for insert to authenticated
  with check (
    (select public.current_device_id()) is not null
    and public.is_live_desktop()
    and (select realtime.topic()) = 'device:' || (select public.current_device_id())::text
  );

-- Nudge only: table name and row id, on the target desktop's private channel.
create or replace function public.notify_remote_command_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    pg_catalog.jsonb_build_object('table', 'remote_commands', 'id', new.id),
    'insert',
    'device:' || new.target_device_id::text,
    true
  );
  return new;
end;
$$;
revoke execute on function public.notify_remote_command_insert() from public, anon, authenticated;

create trigger remote_commands_notify_insert
  after insert on public.remote_commands
  for each row execute function public.notify_remote_command_insert();





