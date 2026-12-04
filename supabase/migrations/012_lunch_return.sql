-- Altera apenas a rotina de ponto e preserva todas as outras permissoes.
-- Normaliza quebras de linha para suportar arquivos Windows e SQL Editor.
begin;
do $attendance_migration$
declare definition text; old_point text; new_point text;
begin
  select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
  old_point:=replace($old_point$    elsif k='pontos' then
      if old.id is not null or d is null or d->>'employee_id' is distinct from m.employee_id then raise exception 'O ponto é pessoal e não pode ser reescrito ou excluído.' using errcode='42501'; end if;
      if not(d ?& array['tipo','foto_url','latitude','longitude','precisao_metros']) or d->>'tipo' is null or jsonb_typeof(d->'foto_url') is distinct from 'string' then raise exception 'Evidências de ponto incompletas.'; end if;
      if d->>'tipo' not in ('entrada','almoco','saida') or d->>'foto_url' not like ('private:ponto-evidencias/'||auth.uid()::text||'/%') or jsonb_typeof(d->'latitude') is distinct from 'number' or jsonb_typeof(d->'longitude') is distinct from 'number' or abs((d->>'latitude')::numeric)>90 or abs((d->>'longitude')::numeric)>180 or coalesce((d->>'precisao_metros')::numeric,0)<=0 then raise exception 'Foto e coordenadas válidas são obrigatórias.'; end if;
      if not exists(select 1 from storage.objects where bucket_id='ponto-evidencias' and name=substring(d->>'foto_url' from length('private:ponto-evidencias/')+1)) then raise exception 'A foto precisa estar armazenada antes do ponto.'; end if;
      d:=d||jsonb_build_object('data_hora',clock_timestamp(),'created_at',clock_timestamp(),'status_localizacao','manual');
      if m.employee->>'regime'='interno' then d:=d||jsonb_build_object('client_id',null,'event_id',null); end if;
      local_day:=(clock_timestamp() at time zone 'America/Sao_Paulo')::date;
      if exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'=d->>'tipo' and coalesce(p.data->>'client_id','')=coalesce(d->>'client_id','') and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then raise exception 'Este tipo de ponto já foi registrado hoje neste local.' using errcode='23505'; end if;
      if d->>'tipo' in ('almoco','saida') and not exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'='entrada' and coalesce(p.data->>'client_id','')=coalesce(d->>'client_id','') and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then raise exception 'Registre a entrada antes de registrar intervalo ou saída.'; end if;
      if m.employee->>'regime'='interno' and d->>'tipo'='saida' and not exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'='almoco' and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then raise exception 'Registre o intervalo antes da saída na rotina interna.'; end if;
      if m.employee->>'regime'='externo' and d->>'tipo'='almoco' then raise exception 'A rotina externa utiliza entrada e saída por restaurante.'; end if;
      if m.employee->>'regime'='externo' then
        select data into v_client from public.agency_records where kind='clients' and id=d->>'client_id' and deleted_at is null;
        if v_client is null or v_client->>'latitude' is null or v_client->>'longitude' is null then raise exception 'Cadastre as coordenadas reais do restaurante antes do ponto externo.'; end if;
        distance_m:=6371000*2*asin(least(1.0,sqrt(power(sin(radians(((d->>'latitude')::double precision-(v_client->>'latitude')::double precision)/2)),2)+cos(radians((d->>'latitude')::double precision))*cos(radians((v_client->>'latitude')::double precision))*power(sin(radians(((d->>'longitude')::double precision-(v_client->>'longitude')::double precision)/2)),2))));
        d:=d||jsonb_build_object('distancia_metros',round(distance_m::numeric,2),'status_localizacao',case when distance_m<=300 and (d->>'precisao_metros')::numeric<=100 then 'no_local' else 'fora_do_raio' end);
      end if;
$old_point$,chr(13),'');
  new_point:=replace($new_point$    elsif k='pontos' then
      if old.id is not null or d is null or d->>'employee_id' is distinct from m.employee_id then raise exception 'O ponto é pessoal e não pode ser reescrito ou excluído.' using errcode='42501'; end if;
      if not(d ?& array['tipo','foto_url','latitude','longitude','precisao_metros']) or d->>'tipo' is null or jsonb_typeof(d->'foto_url') is distinct from 'string' then raise exception 'Evidências de ponto incompletas.'; end if;
      if d->>'tipo' not in ('entrada','almoco','retorno_almoco','saida') or d->>'foto_url' not like ('private:ponto-evidencias/'||auth.uid()::text||'/%') or jsonb_typeof(d->'latitude') is distinct from 'number' or jsonb_typeof(d->'longitude') is distinct from 'number' or abs((d->>'latitude')::numeric)>90 or abs((d->>'longitude')::numeric)>180 or coalesce((d->>'precisao_metros')::numeric,0)<=0 then raise exception 'Foto e coordenadas válidas são obrigatórias.'; end if;
      if not exists(select 1 from storage.objects where bucket_id='ponto-evidencias' and name=substring(d->>'foto_url' from length('private:ponto-evidencias/')+1)) then raise exception 'A foto precisa estar armazenada antes do ponto.'; end if;
      d:=d||jsonb_build_object('data_hora',clock_timestamp(),'created_at',clock_timestamp(),'status_localizacao','manual');
      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='interno' then d:=d||jsonb_build_object('client_id',null,'event_id',null); end if;
      d:=d||jsonb_build_object('fluxo_versao',2);
      local_day:=(clock_timestamp() at time zone 'America/Sao_Paulo')::date;
      if exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'=d->>'tipo' and coalesce(p.data->>'client_id','')=coalesce(d->>'client_id','') and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then raise exception 'Este tipo de ponto já foi registrado hoje neste local.' using errcode='23505'; end if;
      if d->>'tipo' in ('almoco','retorno_almoco','saida') and not exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'='entrada' and coalesce(p.data->>'client_id','')=coalesce(d->>'client_id','') and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then raise exception 'Registre a entrada antes de registrar intervalo ou saída.'; end if;
      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='interno' and d->>'tipo'='saida' and not exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'='almoco' and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then raise exception 'Registre o intervalo antes da saída na rotina interna.'; end if;
      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='interno' and (d->>'tipo'='retorno_almoco' or d->>'tipo'='saida' and exists(
        select 1 from public.agency_records e where e.kind='pontos' and e.deleted_at is null
          and e.data->>'employee_id'=m.employee_id and e.data->>'tipo'='entrada' and e.data->>'fluxo_versao'='2'
          and ((e.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day
      )) and not exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'=case when d->>'tipo'='retorno_almoco' then 'almoco' else 'retorno_almoco' end and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then
        raise exception 'Registre a saída para almoço e a volta do almoço antes de encerrar o expediente.';
      end if;
      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='interno' and exists(select 1 from public.agency_records p where p.kind='pontos' and p.deleted_at is null and p.data->>'employee_id'=m.employee_id and p.data->>'tipo'='saida' and ((p.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=local_day) then
        raise exception 'O expediente de hoje já foi encerrado.';
      end if;
      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='externo' and d->>'tipo' in ('almoco','retorno_almoco') then raise exception 'A rotina externa utiliza entrada e saída por restaurante.'; end if;
      if coalesce(m.employee->>'regime',case when m.role in ('filmmaker','modelo','criadora') then 'externo' else 'interno' end)='externo' then
        select data into v_client from public.agency_records where kind='clients' and id=d->>'client_id' and deleted_at is null;
        if v_client is null or v_client->>'latitude' is null or v_client->>'longitude' is null then raise exception 'Cadastre as coordenadas reais do restaurante antes do ponto externo.'; end if;
        distance_m:=6371000*2*asin(least(1.0,sqrt(power(sin(radians(((d->>'latitude')::double precision-(v_client->>'latitude')::double precision)/2)),2)+cos(radians((d->>'latitude')::double precision))*cos(radians((v_client->>'latitude')::double precision))*power(sin(radians(((d->>'longitude')::double precision-(v_client->>'longitude')::double precision)/2)),2))));
        d:=d||jsonb_build_object('distancia_metros',round(distance_m::numeric,2),'status_localizacao',case when distance_m<=300 and (d->>'precisao_metros')::numeric<=100 then 'no_local' else 'fora_do_raio' end);
      end if;
$new_point$,chr(13),'');
  if position(new_point in definition)>0 then return; end if;
  if position(old_point in definition)=0 then
    raise exception 'A rotina de ponto foi alterada fora da migracao 011. Revise o trecho antes de atualizar; nada foi modificado.';
  end if;
  execute replace(definition,old_point,new_point);
end $attendance_migration$;
commit;
