-- Preserve all data and the current snapshot authorization. Compact bytes BEFORE aggregation.
begin;
do $migration$
declare source text; needle text := 'else r.data end'; replacement text;
begin
  source := pg_get_functiondef('public.agency_snapshot()'::regprocedure);
  if position(needle in source)=0 then raise exception 'Snapshot format changed; compact migration not applied.'; end if;
  replacement := $branch$when r.kind='despesas' and r.data->>'comprovante_arquivo' ~ '^data:(image/(jpeg|png|webp)|application/pdf);base64,'
    then r.data || jsonb_build_object('comprovante_arquivo','private:reembolso-evidencias/'||r.id||'/'||substring(r.data->>'comprovante_arquivo' from '^data:([^;]+);'))
    else r.data end$branch$;
  source := replace(source,'public.agency_snapshot()', 'public.agency_snapshot_compact()');
  source := replace(source,needle,replacement);
  execute source;
end $migration$;
create or replace function public.agency_reimbursement_receipt(p_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m public.agency_members; result jsonb;
begin
  select * into m from public.agency_members where user_id=auth.uid() and active;
  if m.employee_id is null then raise exception 'Conta não vinculada à equipe.' using errcode='42501'; end if;
  select r.data into result from public.agency_records r where r.kind='despesas' and r.id=p_id and r.deleted_at is null
    and (m.role in ('dono','gerente') or m.employee_id='usr-bruna-financeiro' or r.data->>'employee_id'=m.employee_id);
  return result;
end $$;
revoke all on function public.agency_snapshot_compact(), public.agency_reimbursement_receipt(text) from public, anon;
grant execute on function public.agency_snapshot_compact(), public.agency_reimbursement_receipt(text) to authenticated;
commit;
