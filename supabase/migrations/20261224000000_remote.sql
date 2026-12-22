grant select (proof) on public.device_pairings to authenticated;

create or replace function public.clear_remote_command_payload()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.ack_at is null and new.ack_at is not null then
    new.payload := '{}';
  end if;
  return new;
end;
$$;
revoke execute on function public.clear_remote_command_payload() from public, anon, authenticated;
drop trigger if exists remote_command_clear_payload on public.remote_commands;
create trigger remote_command_clear_payload
before update on public.remote_commands
for each row execute function public.clear_remote_command_payload();
