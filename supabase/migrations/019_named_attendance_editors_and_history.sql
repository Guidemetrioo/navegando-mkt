-- Instala ajustes e historico; somente Alexandre e Larissa editam. Nao altera pontos existentes.
-- Correcoes de ponto por autorizacao nominal, nunca pelo cargo generico.
-- Edicao limitada aos dois cadastros nominais autorizados.
begin;
-- Mantem o indice legado sem usá-lo como autorizacao de edicao.
create unique index if not exists agency_single_hr_attendance_editor
 on public.agency_members ((employee->>'attendance_adjustment_access'))
 where active and employee->>'attendance_adjustment_access'='rh';

create or replace function public.agency_can_adjust_ponto() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.agency_members m
 where m.user_id=auth.uid() and m.active and m.employee_id in ('usr-alexandre','usr-larissa'));
$$;

create or replace function public.agency_ponto_for_adjustment(p_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.agency_records;
begin
 if not public.agency_can_adjust_ponto() then raise exception 'Ajuste de ponto restrito ao Alexandre e Larissa.' using errcode='42501'; end if;
 select * into r from public.agency_records where kind='pontos' and id=p_id and deleted_at is null;
 if r.id is null then raise exception 'Ponto nao encontrado.' using errcode='P0002'; end if;
 return jsonb_build_object('id',r.id,'revision',r.revision,'data_hora',r.data->'data_hora','tipo',r.data->'tipo','employee_id',r.data->'employee_id','client_id',r.data->'client_id','ajustes',coalesce(r.data->'ajustes','[]'::jsonb));
end $$;

create or replace function public.agency_adjust_ponto(p_id text,p_expected bigint,p_data_hora timestamptz,p_tipo text,p_motivo text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; r public.agency_records; fingerprint text; prior text; updated_data jsonb; adjustment jsonb;
begin
 if not public.agency_can_adjust_ponto() then raise exception 'Ajuste de ponto restrito ao Alexandre e Larissa.' using errcode='42501'; end if;
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if p_request is null or p_expected is null or p_expected<1 or p_tipo is null or p_tipo not in ('entrada','almoco','retorno_almoco','saida')
    or p_data_hora is null or not isfinite(p_data_hora) or coalesce(length(btrim(p_motivo)),0) not between 3 and 2000 then
  raise exception 'Informe data, tipo e motivo valido para o ajuste.' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(717001);
 fingerprint:=md5(jsonb_build_object('operation','attendance-adjustment','id',p_id,'expected',p_expected,'time',p_data_hora,'type',p_tipo,'reason',btrim(p_motivo))::text);
 select payload_hash into prior from public.agency_requests where actor=auth.uid() and request_id=p_request;
 if prior is not null then
  if prior<>fingerprint then raise exception 'Identificador reutilizado com outro conteudo.' using errcode='22023'; end if;
  return jsonb_build_object('saved',true,'request_id',p_request,'already_applied',true);
 end if;
 select * into r from public.agency_records where kind='pontos' and id=p_id and deleted_at is null for update;
 if r.id is null then raise exception 'Ponto nao encontrado.' using errcode='P0002'; end if;
 if r.revision<>p_expected then raise exception 'O ponto mudou. Reabra o ajuste para conferir a versao atual.' using errcode='40001'; end if;
 if (r.data->>'tipo')=p_tipo and (r.data->>'data_hora')::timestamptz=p_data_hora then raise exception 'Nenhuma alteracao informada.' using errcode='22023'; end if;
 if exists(select 1 from public.agency_records other where other.kind='pontos' and other.deleted_at is null and other.id<>p_id
   and other.data->>'employee_id'=r.data->>'employee_id' and coalesce(other.data->>'client_id','')=coalesce(r.data->>'client_id','')
   and other.data->>'tipo'=p_tipo and ((other.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=(p_data_hora at time zone 'America/Sao_Paulo')::date) then
  raise exception 'Ja existe essa batida neste dia e local.' using errcode='23505';
 end if;
 -- Preserve chronological order when both punches exist; incomplete historical days remain correctable.
 if exists(select 1 from public.agency_records other where other.kind='pontos' and other.deleted_at is null and other.id<>p_id
   and other.data->>'employee_id'=r.data->>'employee_id' and coalesce(other.data->>'client_id','')=coalesce(r.data->>'client_id','')
   and ((other.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=(p_data_hora at time zone 'America/Sao_Paulo')::date
   and ((array_position(array['entrada','almoco','retorno_almoco','saida'],other.data->>'tipo') < array_position(array['entrada','almoco','retorno_almoco','saida'],p_tipo) and (other.data->>'data_hora')::timestamptz>p_data_hora)
    or (array_position(array['entrada','almoco','retorno_almoco','saida'],other.data->>'tipo') > array_position(array['entrada','almoco','retorno_almoco','saida'],p_tipo) and (other.data->>'data_hora')::timestamptz<p_data_hora))) then
  raise exception 'O horario deve respeitar a ordem das batidas existentes.' using errcode='23514';
 end if;
 adjustment:=jsonb_build_object('request_id',p_request,'autor_id',m.employee_id,'autor_nome',m.employee->>'nome','em',clock_timestamp(),'motivo',btrim(p_motivo),
  'antes',jsonb_build_object('data_hora',r.data->'data_hora','tipo',r.data->'tipo'),'depois',jsonb_build_object('data_hora',p_data_hora,'tipo',p_tipo));
 updated_data:=r.data||jsonb_build_object('data_hora',p_data_hora,'tipo',p_tipo,'ajustes',coalesce(r.data->'ajustes','[]'::jsonb)||jsonb_build_array(adjustment));
 update public.agency_records set data=updated_data,revision=revision+1,updated_at=clock_timestamp() where kind='pontos' and id=p_id;
 insert into public.agency_audit(actor,kind,record_id,action,before_data,after_data) values(auth.uid(),'pontos',p_id,'update',r.data,updated_data);
 insert into public.agency_requests(actor,request_id,payload_hash) values(auth.uid(),p_request,fingerprint);
 return jsonb_build_object('saved',true,'request_id',p_request,'revision',r.revision+1);
end $$;
revoke all on function public.agency_can_adjust_ponto(),public.agency_ponto_for_adjustment(text),public.agency_adjust_ponto(text,bigint,timestamptz,text,text,uuid) from public,anon;
grant execute on function public.agency_can_adjust_ponto(),public.agency_ponto_for_adjustment(text),public.agency_adjust_ponto(text,bigint,timestamptz,text,text,uuid) to authenticated;
create or replace function public.agency_adjust_ponto_v2(p_id text,p_expected bigint,p_data_hora timestamptz,p_tipo text,p_motivo text,p_request uuid,p_client_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; r public.agency_records; fingerprint text; prior text; updated_data jsonb; adjustment jsonb;
begin
 if not public.agency_can_adjust_ponto() then raise exception 'Ajuste de ponto restrito ao Alexandre e Larissa.' using errcode='42501'; end if;
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if p_request is null or p_expected is null or p_expected<1 or p_tipo is null or p_tipo not in ('entrada','almoco','retorno_almoco','saida')
    or p_data_hora is null or not isfinite(p_data_hora) or coalesce(length(btrim(p_motivo)),0) not between 3 and 2000 then
  raise exception 'Informe data, tipo e motivo valido para o ajuste.' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(717001);
 fingerprint:=md5(jsonb_build_object('operation','attendance-adjustment','id',p_id,'expected',p_expected,'time',p_data_hora,'type',p_tipo,'reason',btrim(p_motivo),'client_id',p_client_id)::text);
 select payload_hash into prior from public.agency_requests where actor=auth.uid() and request_id=p_request;
 if prior is not null then
  if prior<>fingerprint then raise exception 'Identificador reutilizado com outro conteudo.' using errcode='22023'; end if;
  return jsonb_build_object('saved',true,'request_id',p_request,'already_applied',true);
 end if;
 select * into r from public.agency_records where kind='pontos' and id=p_id and deleted_at is null for update;
 if r.id is null then raise exception 'Ponto nao encontrado.' using errcode='P0002'; end if;
 if r.revision<>p_expected then raise exception 'O ponto mudou. Reabra o ajuste para conferir a versao atual.' using errcode='40001'; end if;
 if p_client_id is not null and not exists(select 1 from public.agency_records where kind='clients' and id=p_client_id and deleted_at is null) then raise exception 'Restaurante invalido.' using errcode='22023'; end if;
 if coalesce(r.data->>'client_id','')=coalesce(p_client_id,'') and (r.data->>'tipo')=p_tipo and (r.data->>'data_hora')::timestamptz=p_data_hora then raise exception 'Nenhuma alteracao informada.' using errcode='22023'; end if;
 if exists(select 1 from public.agency_records other where other.kind='pontos' and other.deleted_at is null and other.id<>p_id
   and other.data->>'employee_id'=r.data->>'employee_id' and coalesce(other.data->>'client_id','')=coalesce(p_client_id,'')
   and other.data->>'tipo'=p_tipo and ((other.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=(p_data_hora at time zone 'America/Sao_Paulo')::date) then
  raise exception 'Ja existe essa batida neste dia e local.' using errcode='23505';
 end if;
 -- Preserve chronological order when both punches exist; incomplete historical days remain correctable.
 if exists(select 1 from public.agency_records other where other.kind='pontos' and other.deleted_at is null and other.id<>p_id
   and other.data->>'employee_id'=r.data->>'employee_id' and coalesce(other.data->>'client_id','')=coalesce(p_client_id,'')
   and ((other.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=(p_data_hora at time zone 'America/Sao_Paulo')::date
   and ((array_position(array['entrada','almoco','retorno_almoco','saida'],other.data->>'tipo') < array_position(array['entrada','almoco','retorno_almoco','saida'],p_tipo) and (other.data->>'data_hora')::timestamptz>p_data_hora)
    or (array_position(array['entrada','almoco','retorno_almoco','saida'],other.data->>'tipo') > array_position(array['entrada','almoco','retorno_almoco','saida'],p_tipo) and (other.data->>'data_hora')::timestamptz<p_data_hora))) then
  raise exception 'O horario deve respeitar a ordem das batidas existentes.' using errcode='23514';
 end if;
 adjustment:=jsonb_build_object('request_id',p_request,'autor_id',m.employee_id,'autor_nome',m.employee->>'nome','em',clock_timestamp(),'motivo',btrim(p_motivo),
  'antes',jsonb_build_object('data_hora',r.data->'data_hora','tipo',r.data->'tipo','client_id',r.data->'client_id'),'depois',jsonb_build_object('data_hora',p_data_hora,'tipo',p_tipo,'client_id',p_client_id));
 updated_data:=r.data||jsonb_build_object('data_hora',p_data_hora,'tipo',p_tipo,'client_id',p_client_id,'ajustes',coalesce(r.data->'ajustes','[]'::jsonb)||jsonb_build_array(adjustment));
 if coalesce(r.data->>'client_id','')<>coalesce(p_client_id,'') then updated_data:=updated_data-'distancia_metros'||jsonb_build_object('event_id',null,'status_localizacao','manual'); end if;
 update public.agency_records set data=updated_data,revision=revision+1,updated_at=clock_timestamp() where kind='pontos' and id=p_id;
 insert into public.agency_audit(actor,kind,record_id,action,before_data,after_data) values(auth.uid(),'pontos',p_id,'update',r.data,updated_data);
 insert into public.agency_requests(actor,request_id,payload_hash) values(auth.uid(),p_request,fingerprint);
 return jsonb_build_object('saved',true,'request_id',p_request,'revision',r.revision+1);
end $$;

create or replace function public.agency_create_manual_ponto(p_employee_id text,p_client_id text,p_data_hora timestamptz,p_tipo text,p_motivo text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; rid text; d jsonb; fingerprint text; prior text;
begin
 if not public.agency_can_adjust_ponto() then raise exception 'Ajuste de ponto restrito ao Alexandre e Larissa.' using errcode='42501'; end if;
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if p_request is null or p_data_hora is null or not isfinite(p_data_hora) or p_tipo is null or p_tipo not in ('entrada','almoco','retorno_almoco','saida') or coalesce(length(btrim(p_motivo)),0) not between 3 and 2000 then raise exception 'Informe funcionario, data, tipo e motivo valido.' using errcode='22023'; end if;
 if not exists(select 1 from public.agency_members where employee_id=p_employee_id and active) then raise exception 'Funcionario invalido.' using errcode='22023'; end if;
 if p_client_id is not null and not exists(select 1 from public.agency_records where kind='clients' and id=p_client_id and deleted_at is null) then raise exception 'Restaurante invalido.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(717001);
 fingerprint:=md5(jsonb_build_object('operation','manual-attendance','employee',p_employee_id,'client',p_client_id,'time',p_data_hora,'type',p_tipo,'reason',btrim(p_motivo))::text);
 select payload_hash into prior from public.agency_requests where actor=auth.uid() and request_id=p_request;
 if prior is not null then
  if prior<>fingerprint then raise exception 'Identificador reutilizado com outro conteudo.' using errcode='22023'; end if;
  return jsonb_build_object('saved',true,'already_applied',true);
 end if;
 if exists(select 1 from public.agency_records other where other.kind='pontos' and other.deleted_at is null and other.data->>'employee_id'=p_employee_id and coalesce(other.data->>'client_id','')=coalesce(p_client_id,'') and other.data->>'tipo'=p_tipo and ((other.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=(p_data_hora at time zone 'America/Sao_Paulo')::date) then raise exception 'Ja existe essa batida neste dia e local.' using errcode='23505'; end if;
 if exists(select 1 from public.agency_records other where other.kind='pontos' and other.deleted_at is null and other.data->>'employee_id'=p_employee_id and coalesce(other.data->>'client_id','')=coalesce(p_client_id,'') and ((other.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date=(p_data_hora at time zone 'America/Sao_Paulo')::date and ((array_position(array['entrada','almoco','retorno_almoco','saida'],other.data->>'tipo')<array_position(array['entrada','almoco','retorno_almoco','saida'],p_tipo) and (other.data->>'data_hora')::timestamptz>p_data_hora) or (array_position(array['entrada','almoco','retorno_almoco','saida'],other.data->>'tipo')>array_position(array['entrada','almoco','retorno_almoco','saida'],p_tipo) and (other.data->>'data_hora')::timestamptz<p_data_hora))) then raise exception 'O horario deve respeitar a ordem das batidas existentes.' using errcode='23514'; end if;
 rid:='ponto-ajuste-'||gen_random_uuid()::text;
 d:=jsonb_build_object('id',rid,'employee_id',p_employee_id,'client_id',p_client_id,'tipo',p_tipo,'data_hora',p_data_hora,'fluxo_versao',2,'created_at',clock_timestamp(),'origem','ajuste_manual','status_localizacao','manual','foto_url','',
 'ajustes',jsonb_build_array(jsonb_build_object('request_id',p_request,'autor_id',m.employee_id,'autor_nome',m.employee->>'nome','em',clock_timestamp(),'motivo',btrim(p_motivo),'operacao','inclusao','antes',null,'depois',jsonb_build_object('data_hora',p_data_hora,'tipo',p_tipo,'client_id',p_client_id))));
 insert into public.agency_records(kind,id,data) values('pontos',rid,d);
 insert into public.agency_audit(actor,kind,record_id,action,before_data,after_data) values(auth.uid(),'pontos',rid,'insert',null,d);
 insert into public.agency_requests(actor,request_id,payload_hash) values(auth.uid(),p_request,fingerprint);
 return jsonb_build_object('saved',true,'id',rid,'revision',1);
end $$;

-- Summary only: never sends selfies, coordinates or other employees' records to unauthorized viewers.
create or replace function public.agency_attendance_adjustment_records(p_history boolean,p_employee text,p_start date,p_end date,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; all_read boolean; result jsonb;
begin
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if m.employee_id is null then raise exception 'Sem acesso.' using errcode='42501'; end if;
 if not p_history and not public.agency_can_adjust_ponto() then raise exception 'Ajuste restrito.' using errcode='42501'; end if;
 all_read:=m.role in ('dono','gerente') or public.agency_can_adjust_ponto();
 select coalesce(jsonb_agg(row_data order by event_time desc,id),'[]'::jsonb) into result from (
  select r.id,(r.data->>'data_hora')::timestamptz event_time,
   jsonb_build_object('id',r.id,'revision',r.revision,'employee_id',r.data->'employee_id','employee_nome',coalesce(e.employee->>'nome',r.data->>'employee_id'),'client_id',r.data->'client_id','client_nome',c.data->>'nome','tipo',r.data->'tipo','data_hora',r.data->'data_hora','origem',r.data->'origem','ajustes',coalesce(r.data->'ajustes','[]'::jsonb)) row_data
  from public.agency_records r left join public.agency_members e on e.employee_id=r.data->>'employee_id' left join public.agency_records c on c.kind='clients' and c.id=r.data->>'client_id'
  where r.kind='pontos' and r.deleted_at is null and (all_read or r.data->>'employee_id'=m.employee_id)
   and (not p_history or jsonb_array_length(coalesce(r.data->'ajustes','[]'::jsonb))>0)
   and (p_employee is null or r.data->>'employee_id'=p_employee)
   and (p_start is null or ((r.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date>=p_start)
   and (p_end is null or ((r.data->>'data_hora')::timestamptz at time zone 'America/Sao_Paulo')::date<=p_end)
  order by event_time desc,r.id limit 51 offset greatest(0,coalesce(p_offset,0))
 ) rows;
 return jsonb_build_object('records',result,'all_read',all_read);
end $$;
revoke all on function public.agency_adjust_ponto_v2(text,bigint,timestamptz,text,text,uuid,text),public.agency_create_manual_ponto(text,text,timestamptz,text,text,uuid),public.agency_attendance_adjustment_records(boolean,text,date,date,integer) from public,anon;
grant execute on function public.agency_adjust_ponto_v2(text,bigint,timestamptz,text,text,uuid,text),public.agency_create_manual_ponto(text,text,timestamptz,text,text,uuid),public.agency_attendance_adjustment_records(boolean,text,date,date,integer) to authenticated;
-- Prevent a normal punch from forging an adjustment trail or a manual origin.
do $protect_attendance_trail$
declare definition text; old_guard text;
begin
 select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
 old_guard:=$guard$elsif k='pontos' then$guard$;
 if position($new$d:=d-'ajustes'-'origem';$new$ in definition)=0 then
  if position(old_guard in definition)=0 then raise exception 'Rotina de ponto nao reconhecida; nenhuma alteracao aplicada.'; end if;
  execute replace(definition,old_guard,old_guard||chr(10)||$new$d:=d-'ajustes'-'origem';$new$);
 end if;
end $protect_attendance_trail$;
commit;
