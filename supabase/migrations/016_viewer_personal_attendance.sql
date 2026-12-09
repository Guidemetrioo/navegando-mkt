-- Mantem consulta para Lucas, permitindo apenas suas proprias batidas.
begin;
do $personal_attendance$
declare definition text; old_guard text; new_guard text;
begin
  select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
  old_guard:=$old$if m.employee_id = 'usr-lucas' then raise exception 'Perfil somente visualização não pode alterar registros.' using errcode='42501'; end if;$old$;
  new_guard:=$new$if m.employee_id = 'usr-lucas' and (
    jsonb_typeof(p_changes) is distinct from 'array'
    or exists (select 1 from jsonb_array_elements(p_changes) x where
      x->>'kind' is distinct from 'pontos'
      or x->'data'->>'employee_id' is distinct from m.employee_id)
  ) then raise exception 'Perfil somente visualização não pode alterar registros.' using errcode='42501'; end if;$new$;
  if position(new_guard in definition)>0 then return; end if;
  if position(old_guard in definition)=0 then
    raise exception 'Rotina de gravacao diferente da esperada. Revise antes de aplicar.';
  end if;
  execute replace(definition,old_guard,new_guard);
end $personal_attendance$;
commit;
