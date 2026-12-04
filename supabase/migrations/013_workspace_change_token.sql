-- Token pequeno para evitar transferir toda a base quando nada mudou.
begin;
create or replace function public.agency_workspace_change_token() returns text
language plpgsql stable security definer set search_path='' as $$
declare token text;
begin
  if not exists(select 1 from public.agency_members where user_id=auth.uid() and active) then
    raise exception 'Conta não vinculada à equipe.' using errcode='42501';
  end if;
  select md5(jsonb_build_object(
    'user',auth.uid(),
    -- Renew one-hour private photo URLs even if no business records change.
    'evidence_window',floor(extract(epoch from statement_timestamp()) / 1800),
    'audit',(select max(seq) from public.agency_audit where kind<>'feedback'),
    'records',(select max(updated_at) from public.agency_records),
    'members',(select jsonb_agg(to_jsonb(m) order by employee_id) from public.agency_members m)
  )::text) into token;
  return token;
end $$;
revoke all on function public.agency_workspace_change_token() from public,anon;
grant execute on function public.agency_workspace_change_token() to authenticated;
commit;
