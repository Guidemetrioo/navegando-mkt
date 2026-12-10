-- Exclusoes logicas e correcoes auditadas. Nao altera registros existentes na instalacao.
begin;
create or replace function public.agency_delete_ponto(p_id text,p_expected bigint,p_motivo text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; r public.agency_records; fingerprint text; prior text; updated jsonb;
begin
 if not public.agency_can_adjust_ponto() then raise exception 'Somente Alexandre e Larissa podem apagar pontos.' using errcode='42501'; end if;
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if p_request is null or p_expected is null or p_expected<1 or coalesce(length(btrim(p_motivo)),0) not between 3 and 2000 then raise exception 'Informe o motivo da exclusao.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(717001);
 fingerprint:=md5(jsonb_build_object('operation','attendance-delete','id',p_id,'expected',p_expected,'reason',btrim(p_motivo))::text);
 select payload_hash into prior from public.agency_requests where actor=auth.uid() and request_id=p_request;
 if prior is not null then
  if prior<>fingerprint then raise exception 'Identificador reutilizado com outro conteudo.' using errcode='22023'; end if;
  return jsonb_build_object('saved',true,'already_applied',true);
 end if;
 select * into r from public.agency_records where kind='pontos' and id=p_id and deleted_at is null for update;
 if r.id is null then raise exception 'Ponto nao encontrado.' using errcode='P0002'; end if;
 if r.revision<>p_expected then raise exception 'O ponto mudou. Reabra para conferir a versao atual.' using errcode='40001'; end if;
 updated:=r.data||jsonb_build_object('ajustes',coalesce(r.data->'ajustes','[]'::jsonb)||jsonb_build_array(jsonb_build_object('operacao','exclusao','autor_id',m.employee_id,'autor_nome',m.employee->>'nome','em',clock_timestamp(),'motivo',btrim(p_motivo),'antes',jsonb_build_object('tipo',r.data->'tipo','data_hora',r.data->'data_hora','client_id',r.data->'client_id'),'depois',null)));
 update public.agency_records set data=updated,deleted_at=clock_timestamp(),updated_at=clock_timestamp(),revision=revision+1 where kind='pontos' and id=p_id;
 insert into public.agency_audit(actor,kind,record_id,action,before_data,after_data) values(auth.uid(),'pontos',p_id,'delete',r.data,updated);
 insert into public.agency_requests(actor,request_id,payload_hash) values(auth.uid(),p_request,fingerprint);
 return jsonb_build_object('saved',true);
end $$;

create or replace function public.agency_reimbursement_for_correction(p_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; r public.agency_records;
begin
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if m.employee_id is null then raise exception 'Sem acesso.' using errcode='42501'; end if;
 select * into r from public.agency_records where kind='despesas' and id=p_id and deleted_at is null;
 if r.id is null then raise exception 'Reembolso nao encontrado.' using errcode='P0002'; end if;
 if r.data->>'employee_id' is distinct from m.employee_id and m.role not in ('dono','gerente') and m.employee_id<>'usr-bruna-financeiro' then raise exception 'Apenas seus proprios reembolsos.' using errcode='42501'; end if;
 return jsonb_build_object('revision',r.revision,'data',r.data);
end $$;

create or replace function public.agency_correct_reimbursement(p_id text,p_expected bigint,p_delete boolean,p_valor numeric,p_descricao text,p_motivo text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; r public.agency_records; tr public.agency_records; updated jsonb; ledger jsonb; fingerprint text; prior text; correction jsonb; manager boolean;
begin
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if m.employee_id is null then raise exception 'Sem acesso.' using errcode='42501'; end if;
 manager:=m.role in ('dono','gerente') or m.employee_id='usr-bruna-financeiro';
 if p_delete is null or p_expected is null or p_expected<1 or p_request is null or coalesce(length(btrim(p_motivo)),0) not between 3 and 2000 then raise exception 'Informe o motivo da correcao.' using errcode='22023'; end if;
 if not p_delete and (p_valor is null or p_valor::text in ('NaN','Infinity','-Infinity') or p_valor<=0 or p_valor<>round(p_valor,2) or nullif(btrim(p_descricao),'') is null) then raise exception 'Informe valor e descricao validos.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(717001);
 fingerprint:=md5(jsonb_build_object('operation','reimbursement-correction','id',p_id,'expected',p_expected,'delete',p_delete,'value',p_valor,'description',p_descricao,'reason',btrim(p_motivo))::text);
 select payload_hash into prior from public.agency_requests where actor=auth.uid() and request_id=p_request;
 if prior is not null then
  if prior<>fingerprint then raise exception 'Identificador reutilizado com outro conteudo.' using errcode='22023'; end if;
  return jsonb_build_object('saved',true,'already_applied',true);
 end if;
 select * into r from public.agency_records where kind='despesas' and id=p_id and deleted_at is null for update;
 if r.id is null then raise exception 'Reembolso nao encontrado.' using errcode='P0002'; end if;
 if r.data->>'employee_id' is distinct from m.employee_id and m.role not in ('dono','gerente') and m.employee_id<>'usr-bruna-financeiro' then raise exception 'Apenas seus proprios reembolsos.' using errcode='42501'; end if;
 if r.revision<>p_expected then raise exception 'O pedido mudou. Reabra para conferir a versao atual.' using errcode='40001'; end if;
 if not manager and r.data->>'status' is distinct from 'pendente' then raise exception 'Pedido ja analisado. Solicite a correcao ao financeiro.' using errcode='23514'; end if;
 if not manager and exists(select 1 from public.agency_records where kind='transacoes' and deleted_at is null and data->>'despesa_gravacao_id'=p_id and data->>'status' is distinct from 'pendente') then raise exception 'Lancamento ja analisado ou pago. Procure o financeiro.' using errcode='23514'; end if;
 if p_delete and (r.data->>'status'='reembolsado' or exists(select 1 from public.agency_records where kind='transacoes' and deleted_at is null and data->>'despesa_gravacao_id'=p_id and data->>'status'='pago')) then raise exception 'Pedido pago nao pode ser apagado; corrija os dados com motivo.' using errcode='23514'; end if;
 if (select count(*) from public.agency_records where kind='transacoes' and deleted_at is null and data->>'despesa_gravacao_id'=p_id)>1 then raise exception 'Mais de um lancamento vinculado. Solicite revisao ao financeiro.' using errcode='23514'; end if;
 correction:=jsonb_build_object('autor_id',m.employee_id,'autor_nome',m.employee->>'nome','em',clock_timestamp(),'motivo',btrim(p_motivo),'operacao',case when p_delete then 'exclusao' else 'edicao' end,'antes',jsonb_build_object('valor',r.data->'valor','descricao',r.data->'descricao'),'depois',case when p_delete then null else jsonb_build_object('valor',p_valor,'descricao',btrim(p_descricao)) end);
 updated:=r.data||jsonb_build_object('correcoes',coalesce(r.data->'correcoes','[]'::jsonb)||jsonb_build_array(correction));
 if not p_delete then updated:=updated||jsonb_build_object('valor',p_valor,'descricao',btrim(p_descricao)); end if;
 update public.agency_records set data=updated,deleted_at=case when p_delete then clock_timestamp() else null end,revision=revision+1,updated_at=clock_timestamp() where kind='despesas' and id=p_id;
 insert into public.agency_audit(actor,kind,record_id,action,before_data,after_data) values(auth.uid(),'despesas',p_id,case when p_delete then 'delete' else 'update' end,r.data,updated);
 for tr in select * from public.agency_records where kind='transacoes' and deleted_at is null and data->>'despesa_gravacao_id'=p_id for update loop
  ledger:=tr.data;
  if not p_delete then ledger:=ledger||jsonb_build_object('valor',p_valor,'descricao','Reembolso: '||btrim(p_descricao)); end if;
  update public.agency_records set data=ledger,deleted_at=case when p_delete then clock_timestamp() else null end,revision=revision+1,updated_at=clock_timestamp() where kind='transacoes' and id=tr.id;
  insert into public.agency_audit(actor,kind,record_id,action,before_data,after_data) values(auth.uid(),'transacoes',tr.id,case when p_delete then 'delete' else 'update' end,tr.data,ledger);
 end loop;
 insert into public.agency_requests(actor,request_id,payload_hash) values(auth.uid(),p_request,fingerprint);
 return jsonb_build_object('saved',true);
end $$;

do $history$
declare definition text;
begin
 select replace(pg_get_functiondef('public.agency_attendance_adjustment_records(boolean,text,date,date,integer)'::regprocedure),chr(13),'') into definition;
 if position('p_history or r.deleted_at is null' in definition)=0 then
  if position($old$r.kind='pontos' and r.deleted_at is null$old$ in definition)=0 then raise exception 'Historico nao reconhecido.'; end if;
  definition:=replace(definition,$old$r.kind='pontos' and r.deleted_at is null$old$,$new$r.kind='pontos' and (p_history or r.deleted_at is null)$new$);
  definition:=replace(definition,$old$'revision',r.revision,$old$,$new$'revision',r.revision,'excluido',r.deleted_at is not null,$new$);
  execute definition;
 end if;
end $history$;
-- New reimbursement requests cannot forge a correction history.
do $protect_reimbursement_history$
declare definition text; marker text;
begin
 select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
 marker:=$old$elsif k='despesas' then$old$;
 if position($check$d:=d-'correcoes';$check$ in definition)=0 then
  if position(marker in definition)=0 then raise exception 'Rotina de reembolso nao reconhecida.'; end if;
  execute replace(definition,marker,marker||chr(10)||$patch$if old.id is null then d:=d-'correcoes'; end if;$patch$);
 end if;
end $protect_reimbursement_history$;
revoke all on function public.agency_delete_ponto(text,bigint,text,uuid),public.agency_reimbursement_for_correction(text),public.agency_correct_reimbursement(text,bigint,boolean,numeric,text,text,uuid) from public,anon;
grant execute on function public.agency_delete_ponto(text,bigint,text,uuid),public.agency_reimbursement_for_correction(text),public.agency_correct_reimbursement(text,bigint,boolean,numeric,text,text,uuid) to authenticated;
commit;
