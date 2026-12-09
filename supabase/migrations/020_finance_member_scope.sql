-- Perfil financeiro nominal, sem permissao para corrigir batidas.
begin;
do $finance_scope$
declare definition text; marker text;
begin
 select replace(pg_get_functiondef('public.agency_snapshot()'::regprocedure),chr(13),'') into definition;
 marker:=$marker$select coalesce(jsonb_agg(jsonb_build_object('kind',r.kind$marker$;
 if position('FINANCE_MEMBER_SCOPE_V1' in definition)=0 then
  if position(marker in definition)=0 then raise exception 'Snapshot nao reconhecido; nenhuma alteracao aplicada.'; end if;
  execute replace(definition,marker,$scope$
  -- FINANCE_MEMBER_SCOPE_V1
  if m.employee_id='usr-bruna-financeiro' then
   select coalesce(jsonb_agg(jsonb_build_object('kind',r.kind,'id',r.id,'revision',r.revision,'data',case when r.kind='clients' then jsonb_strip_nulls(jsonb_build_object('id',r.id,'nome',r.data->'nome','endereco',r.data->'endereco','latitude',r.data->'latitude','longitude',r.data->'longitude','valor_mensalidade',r.data->'valor_mensalidade')) else r.data end) order by r.kind,r.id),'[]'::jsonb) into rows
   from public.agency_records r where r.deleted_at is null and r.kind in ('clients','pontos','despesas','transacoes','salarios');
   return jsonb_build_object('member',jsonb_build_object('employee_id',m.employee_id,'role',m.role,'user_id',auth.uid()),'records',rows||(select coalesce(jsonb_agg(jsonb_build_object('kind','employees','id',employee_id,'revision',1,'data',employee)),'[]'::jsonb) from public.agency_members where active));
  end if;
$scope$||marker);
 end if;
 select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
 marker:=$marker$admin := m.role in ('dono','gerente');$marker$;
 if position('FINANCE_WRITE_SCOPE_V1' in definition)=0 then
  if position(marker in definition)=0 then raise exception 'Commit nao reconhecido; nenhuma alteracao aplicada.'; end if;
  definition:=replace(definition,marker,$scope$
  -- FINANCE_WRITE_SCOPE_V1
  if m.employee_id='usr-bruna-financeiro' and exists(select 1 from jsonb_array_elements(p_changes) x where x->>'kind' not in ('pontos','despesas','transacoes','salarios')) then raise exception 'Perfil financeiro restrito a pontos e financeiro.' using errcode='42501'; end if;
  admin := m.role in ('dono','gerente') or m.employee_id='usr-bruna-financeiro';
$scope$);
  execute definition;
 end if;
 select replace(pg_get_functiondef('public.agency_attendance_adjustment_records(boolean,text,date,date,integer)'::regprocedure),chr(13),'') into definition;
 marker:=$marker$all_read:=m.role in ('dono','gerente') or public.agency_can_adjust_ponto();$marker$;
 if position(marker in definition)>0 then execute replace(definition,marker,$scope$all_read:=m.role in ('dono','gerente') or public.agency_can_adjust_ponto() or m.employee_id='usr-bruna-financeiro';$scope$); end if;
end $finance_scope$;
commit;
