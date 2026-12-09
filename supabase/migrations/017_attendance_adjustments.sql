-- Correcoes de ponto por autorizacao nominal, nunca pelo cargo generico.
-- A conta do RH sera adicionada somente depois de identificada e vinculada.
begin;
-- This flag is stored in the administrator-owned member row, never Auth user metadata.
-- Existing workspace backups already include agency_members and preserve this permission.
create unique index if not exists agency_single_hr_attendance_editor
 on public.agency_members ((employee->>'attendance_adjustment_access'))
 where active and employee->>'attendance_adjustment_access'='rh';

create or replace function public.agency_can_adjust_ponto() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.agency_members m
 where m.user_id=auth.uid() and m.active and (m.employee_id='usr-alexandre' or m.employee->>'attendance_adjustment_access'='rh'));
$$;

create or replace function public.agency_ponto_for_adjustment(p_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.agency_records;
begin
 if not public.agency_can_adjust_ponto() then raise exception 'Ajuste de ponto restrito ao Alexandre e RH autorizado.' using errcode='42501'; end if;
 select * into r from public.agency_records where kind='pontos' and id=p_id and deleted_at is null;
 if r.id is null then raise exception 'Ponto nao encontrado.' using errcode='P0002'; end if;
 return jsonb_build_object('id',r.id,'revision',r.revision,'data_hora',r.data->'data_hora','tipo',r.data->'tipo','employee_id',r.data->'employee_id','ajustes',coalesce(r.data->'ajustes','[]'::jsonb));
end $$;

create or replace function public.agency_adjust_ponto(p_id text,p_expected bigint,p_data_hora timestamptz,p_tipo text,p_motivo text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; r public.agency_records; fingerprint text; prior text; updated_data jsonb; adjustment jsonb;
begin
 if not public.agency_can_adjust_ponto() then raise exception 'Ajuste de ponto restrito ao Alexandre e RH autorizado.' using errcode='42501'; end if;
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
commit;
