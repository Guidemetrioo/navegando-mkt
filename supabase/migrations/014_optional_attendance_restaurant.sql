-- Permite registrar ponto com GPS real sem vincular um restaurante.
-- Preserva as demais regras e nao modifica os registros existentes.
begin;
do $optional_restaurant$
declare definition text; old_guard text; new_guard text;
begin
  select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
  old_guard:=$old$      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='externo' then
        select data into v_client$old$;
  new_guard:=$new$      if nullif(d->>'client_id','') is null then
        d:=(d - 'distancia_metros')||jsonb_build_object('client_id',null,'event_id',null);
      end if;
      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='externo' and nullif(d->>'client_id','') is not null then
        select data into v_client$new$;
  old_guard:=replace(old_guard,chr(13),'');
  new_guard:=replace(new_guard,chr(13),'');
  if position(new_guard in definition)>0 then return; end if;
  if position(old_guard in definition)=0 then
    raise exception 'A rotina de ponto difere da migracao 012. Nada foi alterado; revise antes de aplicar.';
  end if;
  execute replace(definition,old_guard,new_guard);
end $optional_restaurant$;
commit;
