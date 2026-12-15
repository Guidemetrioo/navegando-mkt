-- Follow 028. No existing records are modified. Event deletion remains audited soft-delete.
begin;
set local lock_timeout='3s';
set local statement_timeout='15s';
do $migration$
declare source text; needle text;
begin
 source:=replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'');
 if position('OPTIONAL_ATTENDANCE_ATTRIBUTION_V1' in source)>0 then return;end if;
 if position('ATTENDANCE_UNIFIED_DAY_V1' in source)=0 then raise exception 'Apply unified attendance migration 028 first.';end if;
 needle:=$old$      if d is null and exists(select 1 from public.agency_records r where r.deleted_at is null and r.data->>'event_id'=rid) then raise exception 'Gravação com histórico deve ser cancelada, não excluída.'; end if;$old$;
 if position(needle in source)=0 then raise exception 'Event deletion guard changed; no change applied.';end if;
 source:=replace(source,needle,'      -- Event removal is an audited tombstone; attendance and reimbursements remain untouched.');
 needle:=$old$        if v_client is null then raise exception 'Restaurante selecionado não encontrado.'; end if;$old$;
 if position(needle in source)=0 then raise exception 'Attendance attribution guard changed; no change applied.';end if;
 source:=replace(source,needle,$new$        -- OPTIONAL_ATTENDANCE_ATTRIBUTION_V1: outdated suggestions never block valid evidence.
        if v_client is null then d:=(d-'distancia_metros')||jsonb_build_object('client_id',null,'event_id',null,'status_localizacao','manual');end if;$new$);
 execute source;
end $migration$;
commit;
