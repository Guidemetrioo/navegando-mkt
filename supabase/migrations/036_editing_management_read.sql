-- Allow active management to consult editing; leader-only writes remain unchanged.
begin;
create or replace function public.agency_editing_member() returns text language plpgsql stable security definer set search_path='' as $$
declare employee text;
begin
 select employee_id into employee from public.agency_members
 where user_id=auth.uid() and active and
 (employee_id in ('usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol') or role in ('gerente','dono'));
 if employee is null then raise exception 'Controle disponível apenas à equipe de edição e gestão.' using errcode='42501';end if;
 return employee;
end $$;
revoke all on function public.agency_editing_member() from public,anon,authenticated;
commit;
