-- Dedicated editing workflow. No changes to agency_commit, attendance or existing records.
begin;
create table public.agency_editing_tasks(
 event_id text not null,video_key text not null,editor_id text,deadline date,status text not null default 'pending' check(status in ('pending','editing','done')),
 notes text not null default '',delivery_url text not null default '',revision bigint not null default 1,completed_at timestamptz,updated_at timestamptz not null default now(),
 primary key(event_id,video_key),check(editor_id is null or editor_id in ('usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol')),
 check(length(notes)<=2000 and length(delivery_url)<=2000),check(status<>'done' or editor_id is not null)
);
create table public.agency_editing_requests(request_id uuid primary key,actor uuid not null,payload_hash text not null,created_at timestamptz not null default now());
create table public.agency_editing_audit(id bigint generated always as identity primary key,request_id uuid not null,actor uuid not null,actor_employee text not null,event_id text not null,video_key text not null,production_month date not null,title text not null,restaurant text not null,before_data jsonb,after_data jsonb not null,created_at timestamptz not null default now());
create index agency_editing_audit_month on public.agency_editing_audit(production_month,id desc);
alter table public.agency_editing_tasks enable row level security;alter table public.agency_editing_tasks force row level security;
alter table public.agency_editing_requests enable row level security;alter table public.agency_editing_requests force row level security;
alter table public.agency_editing_audit enable row level security;alter table public.agency_editing_audit force row level security;
revoke all on public.agency_editing_tasks,public.agency_editing_requests,public.agency_editing_audit from public,anon,authenticated;
create function public.agency_editing_member() returns text language plpgsql stable security definer set search_path='' as $$
declare employee text;
begin
 select employee_id into employee from public.agency_members where user_id=auth.uid() and active and employee_id in ('usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol');
 if employee is null then raise exception 'Controle disponível apenas à equipe de edição.' using errcode='42501';end if;return employee;
end $$;
-- Keys exclude validation metadata. Reordering unchanged videos retains assignments.
-- Content changes create a new source key, rather than silently reassigning an old task.
create function public.agency_editing_source(p_month date) returns setof jsonb language sql stable security definer set search_path='' as $$
 with videos as (
 select e.id event_id,e.data->>'data' date,e.data->>'client_id' client_id,v.value video,v.ordinality::int video_index,
 md5((v.value-'aprovado'-'aprovadoPor'-'aprovadoEm')::text) fingerprint,
 coalesce(e.data->'briefing_edicao_videos'->((v.ordinality-1)::int)->>'roteiro',v.value->>'roteiro','') briefing
 from public.agency_records e cross join lateral jsonb_array_elements(case when jsonb_typeof(e.data->'briefing_videos')='array' then e.data->'briefing_videos' else '[]'::jsonb end) with ordinality v
 where e.kind='events' and e.deleted_at is null and e.data->>'tipo'='gravacao' and coalesce(e.data->>'status','')<>'cancelado' and e.data->>'data'>=p_month::text and e.data->>'data'<(p_month+interval '1 month')::date::text
 ), keyed as(select *,fingerprint||'-'||row_number()over(partition by event_id,fingerprint order by video_index)::text video_key from videos)
 select jsonb_build_object('event_id',k.event_id,'video_key',k.video_key,'video_index',k.video_index,'title',coalesce(nullif(k.video->>'titulo',''),'Vídeo '||k.video_index),'date',k.date,'restaurant',coalesce(c.data->>'nome','Restaurante indisponível'),'briefing',k.briefing,'reference_url',coalesce(k.video->>'refUrl',''))
 from keyed k left join public.agency_records c on c.kind='clients' and c.id=k.client_id and c.deleted_at is null;
$$;
create function public.agency_editing_board(p_month date,p_after text default null,p_size integer default 100,p_filter text default 'all',p_editor text default null,p_search text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare employee text;result jsonb;
begin
 employee:=public.agency_editing_member();
 if p_month is null or extract(day from p_month)<>1 or p_size not between 1 and 100 or length(coalesce(p_after,''))>250 or p_filter is null or p_filter not in ('all','open','pending','editing','done','unassigned','overdue') or p_editor is not null and p_editor not in ('usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol') or length(coalesce(p_search,''))>200 then raise exception 'Mês ou página inválidos.' using errcode='22023';end if;
 with rows as materialized(
  select s||jsonb_build_object('editor_id',t.editor_id,'deadline',t.deadline,'status',coalesce(t.status,'pending'),'notes',coalesce(t.notes,''),'delivery_url',coalesce(t.delivery_url,''),'revision',coalesce(t.revision,0),'completed_at',t.completed_at) row,s->>'event_id'||'/'||(s->>'video_key') cursor
  from public.agency_editing_source(p_month) s left join public.agency_editing_tasks t on t.event_id=s->>'event_id' and t.video_key=s->>'video_key'
 ),filtered as(select * from rows where(p_editor is null or row->>'editor_id'=p_editor)and(coalesce(p_search,'')=''or(row->>'title')||' '||(row->>'restaurant') ilike '%'||p_search||'%')and(p_filter='all'or p_filter='open'and row->>'status'<>'done'or p_filter in ('pending','editing','done')and row->>'status'=p_filter or p_filter='unassigned'and row->>'editor_id' is null or p_filter='overdue'and row->>'status'<>'done'and(row->>'deadline')::date<(now()at time zone 'America/Sao_Paulo')::date)),page as(select * from filtered where p_after is null or cursor>p_after order by cursor limit p_size+1),selected as(select * from page order by cursor limit p_size)
 select jsonb_build_object('can_edit',employee='usr-guilherme-guimaraes','filtered_total',(select count(*)from filtered),'rows',coalesce((select jsonb_agg(row order by cursor)from selected),'[]'::jsonb),'next_cursor',case when (select count(*) from page)>p_size then(select max(cursor)from selected)end,
 'summary',jsonb_build_object('total',(select count(*)from rows),'done',(select count(*)from rows where row->>'status'='done'),'editing',(select count(*)from rows where row->>'status'='editing'),'pending',(select count(*)from rows where row->>'status'<>'done'),'unassigned',(select count(*)from rows where row->>'editor_id' is null),'overdue',(select count(*)from rows where row->>'status'<>'done' and (row->>'deadline')::date<(now()at time zone 'America/Sao_Paulo')::date),
 'without_briefing',(select count(*)from public.agency_records e where e.kind='events' and e.deleted_at is null and e.data->>'tipo'='gravacao' and coalesce(e.data->>'status','')<>'cancelado' and e.data->>'data'>=p_month::text and e.data->>'data'<(p_month+interval '1 month')::date::text and case when jsonb_typeof(e.data->'briefing_videos')='array' then jsonb_array_length(e.data->'briefing_videos')else 0 end=0),
 'by_editor',(select jsonb_agg(jsonb_build_object('id',id,'total',(select count(*)from rows where row->>'editor_id'=id),'done',(select count(*)from rows where row->>'editor_id'=id and row->>'status'='done'),'overdue',(select count(*)from rows where row->>'editor_id'=id and row->>'status'<>'done' and (row->>'deadline')::date<(now()at time zone 'America/Sao_Paulo')::date)))from unnest(array['usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol'])id)))into result;
 return result;
end $$;
create function public.agency_editing_update(p_month date,p_changes jsonb,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare employee text;change jsonb;source jsonb;old public.agency_editing_tasks;updated public.agency_editing_tasks;expected bigint;fingerprint text;prior public.agency_editing_requests;editor text;state text;due date;notes text;delivery text;
begin
 employee:=public.agency_editing_member();if employee<>'usr-guilherme-guimaraes' then raise exception 'Somente Guilherme Guimarães altera as tarefas.' using errcode='42501';end if;
 if p_month is null or extract(day from p_month)<>1 or p_request is null or jsonb_typeof(p_changes)is distinct from 'array' or jsonb_array_length(p_changes)not between 1 and 100 then raise exception 'Operação inválida.' using errcode='22023';end if;
 fingerprint:=md5(jsonb_build_object('month',p_month,'changes',p_changes)::text);
 perform pg_advisory_xact_lock(hashtextextended('editing-request:'||p_request::text,0));
 select * into prior from public.agency_editing_requests where request_id=p_request;
 if found then if prior.actor<>auth.uid()or prior.payload_hash<>fingerprint then raise exception 'Identificador já utilizado com outro conteúdo.' using errcode='22023';end if;return jsonb_build_object('saved',true);end if;
 if exists(select 1 from jsonb_array_elements(p_changes)c group by c->>'event_id',c->>'video_key' having count(*)>1)then raise exception 'Vídeo repetido no lote.' using errcode='22023';end if;
 for change in select value from jsonb_array_elements(p_changes)order by value->>'event_id',value->>'video_key' loop
  if not(change?&array['event_id','video_key','expected','editor_id','deadline','status','notes','delivery_url'])or jsonb_typeof(change->'expected')is distinct from 'number' then raise exception 'Tarefa incompleta.' using errcode='22023';end if;
  perform 1 from public.agency_records where kind='events' and id=change->>'event_id' for share;
  select s into source from public.agency_editing_source(p_month)s where s->>'event_id'=change->>'event_id' and s->>'video_key'=change->>'video_key';
  if source is null then raise exception 'O vídeo ou o briefing mudou. Atualize a lista.' using errcode='40001';end if;
  perform pg_advisory_xact_lock(hashtextextended('editing-task:'||(change->>'event_id')||'/'||(change->>'video_key'),0));
  select * into old from public.agency_editing_tasks where event_id=change->>'event_id' and video_key=change->>'video_key';
  expected:=(change->>'expected')::bigint;if expected<0 or coalesce(old.revision,0)<>expected then raise exception 'Tarefa alterada em outra sessão. Atualize a lista.' using errcode='40001';end if;
  editor:=nullif(change->>'editor_id','');state:=change->>'status';due:=nullif(change->>'deadline','')::date;notes:=coalesce(change->>'notes','');delivery:=coalesce(change->>'delivery_url','');
  if editor is not null and not exists(select 1 from public.agency_members where employee_id=editor and active and employee_id in ('usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol'))then raise exception 'Editor inválido ou inativo.' using errcode='22023';end if;
  if state is null or state not in ('pending','editing','done')or length(notes)>2000 or length(delivery)>2000 or delivery<>''and delivery!~'^https://'or state='done'and editor is null then raise exception 'Confira responsável, status, observação e link HTTPS.' using errcode='22023';end if;
  insert into public.agency_editing_tasks as target(event_id,video_key,editor_id,deadline,status,notes,delivery_url,revision,completed_at)
  values(change->>'event_id',change->>'video_key',editor,due,state,notes,delivery,expected+1,case when state='done'then coalesce(old.completed_at,now())end)
  on conflict(event_id,video_key)do update set editor_id=excluded.editor_id,deadline=excluded.deadline,status=excluded.status,notes=excluded.notes,delivery_url=excluded.delivery_url,revision=excluded.revision,completed_at=excluded.completed_at,updated_at=now() returning * into updated;
  insert into public.agency_editing_audit(request_id,actor,actor_employee,event_id,video_key,production_month,title,restaurant,before_data,after_data)
  values(p_request,auth.uid(),employee,updated.event_id,updated.video_key,p_month,source->>'title',source->>'restaurant',case when old.event_id is not null then to_jsonb(old)end,to_jsonb(updated));
 end loop;
 insert into public.agency_editing_requests(request_id,actor,payload_hash)values(p_request,auth.uid(),fingerprint);
 return jsonb_build_object('saved',true);
end $$;
create function public.agency_editing_history(p_month date,p_before bigint default null)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform public.agency_editing_member();if p_month is null or extract(day from p_month)<>1 then raise exception 'Mês inválido.' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(x)order by x.id desc),'[]'::jsonb)into result from(select id,event_id,video_key,title,restaurant,before_data,after_data,created_at,actor_employee from public.agency_editing_audit where production_month=p_month and(p_before is null or id<p_before)order by id desc limit 50)x;return jsonb_build_object('rows',result);
end $$;
revoke all on function public.agency_editing_member(),public.agency_editing_source(date)from public,anon,authenticated;
revoke all on function public.agency_editing_board(date,text,integer,text,text,text),public.agency_editing_update(date,jsonb,uuid),public.agency_editing_history(date,bigint)from public,anon;
grant execute on function public.agency_editing_board(date,text,integer,text,text,text),public.agency_editing_update(date,jsonb,uuid),public.agency_editing_history(date,bigint)to authenticated;
commit;
