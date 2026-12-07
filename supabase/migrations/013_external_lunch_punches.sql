-- Libera batidas de inicio e termino do almoco para equipe externa (videomakers e modelos)
begin;
do $external_lunch_migration$
declare definition text; old_rule text; new_rule text;
begin
  select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
  old_rule:=replace($old_rule$      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='externo' and d->>'tipo' in ('almoco','retorno_almoco') then raise exception 'A rotina externa utiliza entrada e saída por restaurante.'; end if;$old_rule$,chr(13),'');
  new_rule:=replace($new_rule$      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='externo' and d->>'tipo'='retorno_almoco' and not exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'='almoco' and coalesce(p.data->>'client_id','')=coalesce(d->>'client_id','') and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then raise exception 'Registre o início do almoço antes do término do almoço.'; end if;$new_rule$,chr(13),'');
  if position(new_rule in definition)>0 then return; end if;
  if position(old_rule in definition)=0 then
    raise exception 'Regra de ponto externo nao encontrada na funcao agency_commit; nenhuma alteracao aplicada.';
  end if;
  execute replace(definition,old_rule,new_rule);
end $external_lunch_migration$;
commit;
