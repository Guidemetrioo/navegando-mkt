-- One rule for all employees. Prerequisites removed, but identity, selfie,
-- GPS, day-scoped duplicate guard, serialization and audit remain enforced.
begin;
do $migration$
declare source text; body text; prefix text; suffix text; start_at integer; end_at integer; day_at integer; place_at integer;
begin
 source:=replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'');
 if position('ATTENDANCE_UNIFIED_DAY_V1' in source)>0 then return; end if;
 start_at:=position('    elsif k=''pontos'' then' in source);
 end_at:=position('    elsif k=''despesas'' then' in source);
 if start_at=0 or end_at<=start_at then raise exception 'Attendance branch changed; migration not applied.'; end if;
 body:=substring(source from start_at for end_at-start_at);
 day_at:=position('      local_day:=' in body);
 place_at:=position('      if nullif(d->>''client_id'','''') is null then' in body);
 if day_at=0 or place_at<=day_at or position($normalize$      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='interno' then d:=d||jsonb_build_object('client_id',null,'event_id',null); end if;$normalize$ in body)=0 or position($external$      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='externo' and nullif(d->>'client_id','') is not null then$external$ in body)=0 then
   raise exception 'Attendance rules changed; migration not applied.';
 end if;
 prefix:=replace(substring(body from 1 for day_at-1),$normalize$      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='interno' then d:=d||jsonb_build_object('client_id',null,'event_id',null); end if;$normalize$,'');
 suffix:=replace(substring(body from place_at),$external$      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='externo' and nullif(d->>'client_id','') is not null then$external$,'      if nullif(d->>''client_id'','''') is not null then');
 body:=prefix||$rules$      -- ATTENDANCE_UNIFIED_DAY_V1: location is evidence, never a sequence boundary.
      local_day:=(clock_timestamp() at time zone 'America/Sao_Paulo')::date;
      if exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'=d->>'tipo' and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then
        raise exception 'Este tipo de ponto já foi registrado hoje.' using errcode='23505';
      end if;
$rules$||suffix;
 execute substring(source from 1 for start_at-1)||body||substring(source from end_at);
end $migration$;
commit;
