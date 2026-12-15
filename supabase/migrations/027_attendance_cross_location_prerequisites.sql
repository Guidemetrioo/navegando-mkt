-- Only remove restaurant equality from prerequisite punches; preserve evidence,
-- identity, business date, duplicate protection, hours and existing audit records.
begin;
do $migration$
declare source text; entry_old text; entry_new text; lunch_old text; lunch_new text;
begin
 source:=replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'');
 entry_old:=$old$p.data->>'tipo'='entrada' and coalesce(p.data->>'client_id','')=coalesce(d->>'client_id','') and$old$;
 entry_new:=$new$p.data->>'tipo'='entrada' and$new$;
 lunch_old:=$old$p.data->>'tipo'='almoco' and coalesce(p.data->>'client_id','')=coalesce(d->>'client_id','') and$old$;
 lunch_new:=$new$p.data->>'tipo'='almoco' and$new$;
 if position(entry_old in source)=0 and position(lunch_old in source)=0 then
   if position(entry_new in source)>0 and position(lunch_new in source)>0 then return; end if;
   raise exception 'Attendance prerequisite format changed; migration not applied.';
 end if;
 if position(entry_old in source)=0 or position(lunch_old in source)=0 then
   raise exception 'Attendance prerequisite format changed; migration not applied.';
 end if;
 source:=replace(replace(source,entry_old,entry_new),lunch_old,lunch_new);
 execute source;
end $migration$;
commit;
