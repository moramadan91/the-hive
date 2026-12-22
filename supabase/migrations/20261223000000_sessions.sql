-- Make session liveness follow Supabase Auth and provide owner session controls.

-- A JWT session id is live only while Auth still owns it for this user.
create or replace function public.current_session_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_raw text;
  v_session uuid;
begin
  v_raw := (select auth.jwt() ->> 'session_id');
  if v_raw is null then return null; end if;
  begin
    v_session := v_raw::uuid;
  exception when others then
    return null;
  end;
  if exists (
    select 1 from auth.sessions s
    where s.id = v_session and s.user_id = (select auth.uid())
      and (s.not_after is null or s.not_after > pg_catalog.now())
  ) then return v_session; end if;
  return null;
end;
$$;

-- A browser session must be live; otherwise an ended device session could
-- appear to be a website session after its device binding stopped resolving.
create or replace function public.is_website_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and public.current_session_id() is not null
    and not public.has_device_session();
$$;

-- Preserve device revocation's lock order, cleanup and audit event, while
-- ending every Auth session bound to the device as part of the same action.
create or replace function public.revoke_device(device_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or public.current_session_id() is null then raise exception 'not authenticated'; end if;
  perform 1 from public.devices d
  where d.id = revoke_device.device_id and d.user_id = v_uid
  order by d.id for update;
  if not found then raise exception 'device not found'; end if;
  perform 1 from public.device_links dl
  where dl.user_id = v_uid
    and (dl.mobile_device_id = revoke_device.device_id or dl.desktop_device_id = revoke_device.device_id)
  order by dl.id for update;
  update public.devices d set revoked_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where d.id = revoke_device.device_id and d.user_id = v_uid and d.revoked_at is null;
  update public.device_links dl set revoked_at = pg_catalog.now()
  where dl.user_id = v_uid and dl.revoked_at is null
    and (dl.mobile_device_id = revoke_device.device_id or dl.desktop_device_id = revoke_device.device_id);
  update public.device_sessions ds set ended_at = pg_catalog.now()
  where ds.user_id = v_uid and ds.device_id = revoke_device.device_id and ds.ended_at is null;
  delete from auth.sessions s
  using public.device_sessions ds
  where ds.user_id = v_uid and ds.device_id = revoke_device.device_id and s.id = ds.session_id and s.user_id = v_uid;
  update public.remote_commands rc set status = 'expired', ack_at = pg_catalog.now()
  where rc.user_id = v_uid and rc.status = 'pending'
    and (rc.sender_device_id = revoke_device.device_id or rc.target_device_id = revoke_device.device_id);
  insert into public.audit_events (user_id, device_id, event_type, summary)
  values (v_uid, revoke_device.device_id, 'device_revoked', 'Device revoked');
  return 'revoked';
end;
$$;

-- Return only live Auth sessions owned by the caller, with no IP disclosure.
create or replace function public.list_sessions()
returns table (id uuid, device_id uuid, name text, platform text, user_agent text, created_at timestamptz, last_active_at timestamptz, is_current boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_read_owner() then raise exception 'not authorized'; end if;
  return query
  select s.id, ds.device_id, d.name, d.platform, s.user_agent, s.created_at,
    greatest(coalesce(d.last_seen_at, s.created_at), coalesce(s.refreshed_at at time zone 'UTC', s.created_at), s.created_at),
    s.id = public.current_session_id()
  from auth.sessions s
  left join public.device_sessions ds on ds.session_id = s.id and ds.user_id = s.user_id
  left join public.devices d on d.id = ds.device_id and d.user_id = ds.user_id
  where s.user_id = (select auth.uid()) and (s.not_after is null or s.not_after > pg_catalog.now())
  order by (s.id = public.current_session_id()) desc,
    greatest(coalesce(d.last_seen_at, s.created_at), coalesce(s.refreshed_at at time zone 'UTC', s.created_at), s.created_at) desc;
end;
$$;

-- End one caller-owned session; device sessions use the full device revoke path.
create or replace function public.revoke_session(session_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_device uuid;
begin
  if not public.can_read_owner() then raise exception 'not authorized'; end if;
  if not exists (select 1 from auth.sessions s where s.id = revoke_session.session_id and s.user_id = v_uid) then
    raise exception 'session not found';
  end if;
  select ds.device_id into v_device from public.device_sessions ds
  where ds.session_id = revoke_session.session_id and ds.user_id = v_uid;
  if v_device is not null then
    perform public.revoke_device(v_device);
  else
    delete from auth.sessions s where s.id = revoke_session.session_id and s.user_id = v_uid;
    insert into public.audit_events (user_id, event_type, summary)
    values (v_uid, 'session_revoked', 'Browser session ended');
  end if;
  return 'revoked';
end;
$$;

-- End every other session, locking affected devices in stable id order.
create or replace function public.revoke_other_sessions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_current uuid := public.current_session_id();
  v_current_device uuid := public.current_device_id();
  v_count integer;
  v_ended integer := 0;
  v_device uuid;
begin
  if not public.can_read_owner() then raise exception 'not authorized'; end if;
  for v_device in
    select distinct ds.device_id from public.device_sessions ds
    join auth.sessions s on s.id = ds.session_id and s.user_id = ds.user_id
    join public.devices d on d.id = ds.device_id and d.user_id = ds.user_id
    where ds.user_id = v_uid and ds.device_id <> coalesce(v_current_device, '00000000-0000-0000-0000-000000000000'::uuid)
      and d.revoked_at is null and (s.not_after is null or s.not_after > pg_catalog.now())
    order by ds.device_id
  loop
    perform 1 from public.devices d where d.id = v_device and d.user_id = v_uid order by d.id for update;
    select count(*)::integer into v_count from public.device_sessions ds
    join auth.sessions s on s.id = ds.session_id and s.user_id = ds.user_id
    where ds.user_id = v_uid and ds.device_id = v_device;
    v_ended := v_ended + v_count;
    perform public.revoke_device(v_device);
  end loop;
  delete from auth.sessions s where s.user_id = v_uid and s.id <> v_current;
  get diagnostics v_count = row_count;
  v_ended := v_ended + v_count;
  if v_ended > 0 then
    insert into public.audit_events (user_id, event_type, summary)
    values (v_uid, 'other_sessions_revoked', 'Other sessions ended');
  end if;
  return v_ended;
end;
$$;

revoke execute on function public.current_session_id() from public, anon;
revoke execute on function public.is_website_session() from public, anon;
revoke execute on function public.revoke_device(uuid) from public, anon;
revoke execute on function public.list_sessions() from public, anon;
revoke execute on function public.revoke_session(uuid) from public, anon;
revoke execute on function public.revoke_other_sessions() from public, anon;
grant execute on function public.current_session_id() to authenticated;
grant execute on function public.is_website_session() to authenticated;
grant execute on function public.revoke_device(uuid) to authenticated;
grant execute on function public.list_sessions() to authenticated;
grant execute on function public.revoke_session(uuid) to authenticated;
grant execute on function public.revoke_other_sessions() to authenticated;
