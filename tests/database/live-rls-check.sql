-- Checks row level security on a real Supabase project. Run it in the SQL editor.
-- It always ends with an error that carries the results, so Postgres rolls
-- back everything it created. No row stays behind.
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  s_desk uuid := gen_random_uuid(); s_phone uuid := gen_random_uuid();
  s_web uuid := gen_random_uuid(); s_b uuid := gen_random_uuid();
  key text := repeat('A', 43) || '=';
  desk uuid; phone uuid; desk_b uuid; proj uuid; n int; r text := ''; t text;
begin
  insert into auth.users (id) values (a), (b);
  insert into auth.sessions (id, user_id) values
    (s_desk, a), (s_phone, a), (s_web, a), (s_b, b);

  -- User A: desktop with one project, then a linked phone. User B: desktop.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'session_id', s_desk, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  desk := public.register_device('a-desk', 'macos', key, '{}');
  insert into public.projects (user_id, display_name) values (a, 'a-project') returning id into proj;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'session_id', s_phone, 'role', 'authenticated')::text, true);
  phone := public.register_device('a-phone', 'ios', key, '{}');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'session_id', s_b, 'role', 'authenticated')::text, true);
  desk_b := public.register_device('b-desk', 'macos', key, '{}');

  select count(*) into n from public.profiles;
  r := r || case when n = 1 then 'PASS' else 'FAIL' end || ' B sees only own profile' || chr(10);
  select count(*) into n from public.devices;
  r := r || case when n = 1 then 'PASS' else 'FAIL' end || ' B sees only own device' || chr(10);
  select count(*) into n from public.projects;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' B cannot read A project' || chr(10);
  update public.projects set display_name = 'x' where id = proj; get diagnostics n = row_count;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' B cannot update A project' || chr(10);
  delete from public.projects where id = proj; get diagnostics n = row_count;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' B cannot delete A project' || chr(10);
  begin
    insert into public.projects (user_id, display_name) values (a, 'forged');
    r := r || 'FAIL B cannot create a row as A' || chr(10);
  exception when insufficient_privilege then
    r := r || 'PASS B cannot create a row as A' || chr(10);
  end;

  execute 'reset role';
  begin
    perform public.revoke_session(s_desk);
    r := r || 'FAIL B cannot end A session' || chr(10);
  exception when others then
    r := r || 'PASS B cannot end A session' || chr(10);
  end;
  insert into public.device_links (user_id, mobile_device_id, desktop_device_id) values (a, phone, desk);

  -- A's phone sends a command: the trigger must notify A's desktop channel.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'session_id', s_phone, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.submit_command(desk, json_build_object('request_id', gen_random_uuid(), 'sender_device_id', phone,
    'target_device_id', desk, 'issued_at', now(), 'expires_at', now() + interval '5 minutes')::text, repeat('A', 86) || '==');
  t := 'device:' || desk::text;
  perform set_config('realtime.topic', t, true);
  select count(*) into n from realtime.messages where topic = t;
  r := r || case when n = 1 then 'PASS' else 'FAIL' end || ' linked phone hears A channel, n=' || n || chr(10);
  begin
    insert into realtime.messages (topic, extension) values (t, 'broadcast');
    r := r || 'FAIL phone cannot send on A channel' || chr(10);
  exception when insufficient_privilege then
    r := r || 'PASS phone cannot send on A channel' || chr(10);
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'session_id', s_b, 'role', 'authenticated')::text, true);
  select count(*) into n from realtime.messages where topic = t;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' B cannot hear A channel' || chr(10);
  select count(*) into n from public.remote_commands;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' B cannot read A commands' || chr(10);
  begin
    insert into realtime.messages (topic, extension) values (t, 'broadcast');
    r := r || 'FAIL B cannot send on A channel' || chr(10);
  exception when insufficient_privilege then
    r := r || 'PASS B cannot send on A channel' || chr(10);
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'session_id', s_desk, 'role', 'authenticated')::text, true);
  select count(*) into n from realtime.messages where topic = t;
  r := r || case when n = 1 then 'PASS' else 'FAIL' end || ' A desktop hears own channel, n=' || n || chr(10);
  begin
    insert into realtime.messages (topic, extension) values (t, 'broadcast');
    r := r || 'PASS A desktop can send on own channel' || chr(10);
  exception when others then
    r := r || 'FAIL A desktop can send on own channel: ' || sqlerrm || chr(10);
  end;
  perform set_config('realtime.topic', 'device:not-a-uuid', true);
  select count(*) into n from realtime.messages;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' malformed topic reads nothing' || chr(10);

  -- Website session, then a revoked desktop.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'session_id', s_web, 'role', 'authenticated')::text, true);
  select count(*) into n from public.devices;
  r := r || case when n = 2 then 'PASS' else 'FAIL' end || ' website session lists A devices' || chr(10);
  select count(*) into n from public.projects;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' website session cannot read projects' || chr(10);
  execute 'reset role';
  delete from auth.sessions where id = s_web;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'session_id', s_web, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.devices;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' ended website session reads nothing' || chr(10);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'session_id', s_phone, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.revoke_device(desk);
  execute 'reset role';
  select count(*) into n from auth.sessions where id = s_desk;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' revoked device auth session is gone' || chr(10);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'session_id', s_desk, 'role', 'authenticated')::text, true);
  perform set_config('realtime.topic', t, true);
  execute 'set local role authenticated';
  select (select count(*) from public.projects) + (select count(*) from public.devices)
    + (select count(*) from realtime.messages) into n;
  r := r || case when n = 0 then 'PASS' else 'FAIL' end || ' revoked desktop reads nothing' || chr(10);

  execute 'reset role';
  raise exception E'RESULTS (rolled back)\n%', r;
end
$$;
