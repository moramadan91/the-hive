-- Delete the caller's account. Every table of ours follows by cascade.
-- Only a session that began in the last ten minutes may do this, so a token
-- that was taken from a device is not enough: the password is needed again.
create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (
    select 1 from auth.sessions s
    where s.id = public.current_session_id() and s.user_id = v_uid
      and s.created_at > pg_catalog.now() - interval '10 minutes'
  ) then
    raise exception 'sign in again';
  end if;
  delete from auth.users u where u.id = v_uid;
end;
$$;

revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
