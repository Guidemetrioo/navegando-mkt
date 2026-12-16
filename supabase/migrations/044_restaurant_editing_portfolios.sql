-- Monthly ownership by client ID. Existing video tasks/evidence remain unchanged.
begin;
create table public.agency_editing_restaurants(
 production_month date not null check(extract(day from production_month)=1),client_id text not null,
 editor_id text check(editor_id is null or editor_id in ('usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol')),
 revision bigint not null default 1,updated_at timestamptz not null default now(),primary key(production_month,client_id));
create table public.agency_editing_restaurant_audit(id bigint generated always as identity primary key,production_month date not null,client_id text not null,restaurant text not null,actor_employee text not null,request_id uuid not null,before_data jsonb,after_data jsonb not null,created_at timestamptz not null default now());
create index agency_editing_restaurant_audit_month on public.agency_editing_restaurant_audit(production_month,id desc);
alter table public.agency_editing_restaurants enable row level security;alter table public.agency_editing_restaurants force row level security;
alter table public.agency_editing_restaurant_audit enable row level security;alter table public.agency_editing_restaurant_audit force row level security;
revoke all on public.agency_editing_restaurants,public.agency_editing_restaurant_audit from public,anon,authenticated;
create function public.agency_editing_restaurant_source(p_month date)returns setof jsonb language sql stable security definer set search_path='' as $$
 with events as materialized(select e.id,e.data from public.agency_records e where e.kind='events'and e.deleted_at is null and e.data->>'tipo'='gravacao'and coalesce(e.data->>'status','')<>'cancelado'and e.data->>'data'>=p_month::text and e.data->>'data'<(p_month+interval '1 month')::date::text),
 videos as(select e.data->>'client_id'client_id,s,t.status from public.agency_editing_source(p_month)s join events e on e.id=s->>'event_id'left join public.agency_editing_tasks t on t.event_id=s->>'event_id'and t.video_key=s->>'video_key')
 select jsonb_build_object('client_id',c.id,'restaurant',c.data->>'nome','events',(select count(*)from events e where e.data->>'client_id'=c.id),'videos',(select count(*)from videos v where v.client_id=c.id),'done',(select count(*)from videos v where v.client_id=c.id and v.status='done'),'editor_id',a.editor_id,'revision',coalesce(a.revision,0))
 from public.agency_records c left join public.agency_editing_restaurants a on a.production_month=p_month and a.client_id=c.id
 where c.kind='clients'and c.deleted_at is null and(exists(select 1 from events e where e.data->>'client_id'=c.id)or a.client_id is not null);
$$;
create function public.agency_editing_restaurants_board(p_month date,p_after text default null,p_editor text default null,p_search text default '',p_unassigned boolean default false)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member text;result jsonb;
begin
 member:=public.agency_editing_member();
 if p_month is null or extract(day from p_month)<>1 or length(coalesce(p_after,''))>100 or length(coalesce(p_search,''))>200 or p_editor is not null and p_editor not in ('usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol')then raise exception 'Filtros inválidos.'using errcode='22023';end if;
 with source as materialized(select s from public.agency_editing_restaurant_source(p_month)s),filtered as(select s from source where(p_editor is null or s->>'editor_id'=p_editor)and(not coalesce(p_unassigned,false)or s->>'editor_id' is null)and(s->>'restaurant')ilike '%'||coalesce(p_search,'')||'%'),page as(select s from filtered where p_after is null or s->>'client_id'>p_after order by s->>'client_id'limit 51),selected as(select s from page order by s->>'client_id'limit 50)
 select jsonb_build_object('can_edit',member='usr-guilherme-guimaraes','rows',coalesce((select jsonb_agg(s order by s->>'client_id')from selected),'[]'::jsonb),'next_cursor',case when(select count(*)from page)>50 then(select max(s->>'client_id')from selected)end,'filtered_total',(select count(*)from filtered),'summary',jsonb_build_object('restaurants',(select count(*)from source),'videos',coalesce((select sum((s->>'videos')::int)from source),0),'done',coalesce((select sum((s->>'done')::int)from source),0),'unassigned',(select count(*)from source where s->>'editor_id'is null),'by_editor',(select jsonb_agg(jsonb_build_object('id',id,'restaurants',(select count(*)from source where s->>'editor_id'=id),'videos',coalesce((select sum((s->>'videos')::int)from source where s->>'editor_id'=id),0)))from unnest(array['usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol'])id)))into result;
 return result;
end $$;
create function public.agency_assign_editing_restaurant(p_month date,p_client text,p_editor text,p_expected bigint,p_request uuid)returns jsonb language plpgsql security definer set search_path='' as $$
declare member text;fingerprint text;prior public.agency_editing_requests;old public.agency_editing_restaurants;updated public.agency_editing_restaurants;name text;
begin
 member:=public.agency_editing_member();if member<>'usr-guilherme-guimaraes'then raise exception 'Somente Guilherme Guimarães distribui restaurantes.'using errcode='42501';end if;
 if p_month is null or extract(day from p_month)<>1 or p_expected is null or p_expected<0 or p_request is null or p_client is null or p_editor is not null and p_editor not in ('usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol')then raise exception 'Dados inválidos.'using errcode='22023';end if;
 fingerprint:=md5(jsonb_build_object('operation','restaurant-owner','month',p_month,'client',p_client,'editor',p_editor,'expected',p_expected)::text);
 perform pg_advisory_xact_lock(hashtextextended('editing-request:'||p_request::text,0));select *into prior from public.agency_editing_requests where request_id=p_request;
 if found then if prior.actor<>auth.uid()or prior.payload_hash<>fingerprint then raise exception 'Identificador reutilizado.'using errcode='22023';end if;return jsonb_build_object('saved',true);end if;
 select data->>'nome'into name from public.agency_records where kind='clients'and id=p_client and deleted_at is null for share;if name is null then raise exception 'Restaurante indisponível.'using errcode='22023';end if;
 if p_editor is not null and not exists(select 1 from public.agency_members where employee_id=p_editor and active)then raise exception 'Editor inativo.'using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('editing-restaurant:'||p_month::text||':'||p_client,0));select *into old from public.agency_editing_restaurants where production_month=p_month and client_id=p_client;
 if coalesce(old.revision,0)<>p_expected then raise exception 'A distribuição mudou. Atualize a lista.'using errcode='40001';end if;
 insert into public.agency_editing_restaurants(production_month,client_id,editor_id,revision)values(p_month,p_client,p_editor,p_expected+1)on conflict(production_month,client_id)do update set editor_id=excluded.editor_id,revision=excluded.revision,updated_at=now()returning *into updated;
 insert into public.agency_editing_restaurant_audit(production_month,client_id,restaurant,actor_employee,request_id,before_data,after_data)values(p_month,p_client,name,member,p_request,case when old.client_id is not null then to_jsonb(old)end,to_jsonb(updated));
 insert into public.agency_editing_requests(request_id,actor,payload_hash)values(p_request,auth.uid(),fingerprint);return jsonb_build_object('saved',true);
end $$;
create function public.agency_editing_restaurant_briefings(p_month date,p_client text,p_after text default null)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform public.agency_editing_member();if p_month is null or extract(day from p_month)<>1 or p_client is null or length(coalesce(p_after,''))>250 then raise exception 'Dados inválidos.'using errcode='22023';end if;
 with source as(select s||jsonb_build_object('editor_id',a.editor_id,'deadline',t.deadline,'status',coalesce(t.status,'pending'),'notes',coalesce(t.notes,''),'delivery_url',coalesce(t.delivery_url,''),'revision',coalesce(t.revision,0),'completed_at',t.completed_at)row,(s->>'event_id')||'/'||(s->>'video_key')cursor from public.agency_editing_source(p_month)s join public.agency_records e on e.kind='events'and e.id=s->>'event_id'and e.data->>'client_id'=p_client left join public.agency_editing_tasks t on t.event_id=s->>'event_id'and t.video_key=s->>'video_key'left join public.agency_editing_restaurants a on a.production_month=p_month and a.client_id=p_client),page as(select *from source where p_after is null or cursor>p_after order by cursor limit 101),selected as(select *from page order by cursor limit 100)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(row order by cursor)from selected),'[]'::jsonb),'next_cursor',case when(select count(*)from page)>100 then(select max(cursor)from selected)end)into result;return result;
end $$;
create function public.agency_editing_restaurant_history(p_month date,p_before bigint default null)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform public.agency_editing_member();if p_month is null or extract(day from p_month)<>1 then raise exception 'Mês inválido.'using errcode='22023';end if;
 select jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(x)order by x.id desc),'[]'::jsonb))into result from(select id,restaurant,client_id,actor_employee,before_data,after_data,created_at from public.agency_editing_restaurant_audit where production_month=p_month and(p_before is null or id<p_before)order by id desc limit 50)x;return result;
end $$;
revoke all on function public.agency_editing_restaurant_source(date)from public,anon,authenticated;
revoke all on function public.agency_editing_restaurants_board(date,text,text,text,boolean),public.agency_assign_editing_restaurant(date,text,text,bigint,uuid),public.agency_editing_restaurant_briefings(date,text,text),public.agency_editing_restaurant_history(date,bigint)from public,anon;
grant execute on function public.agency_editing_restaurants_board(date,text,text,text,boolean),public.agency_assign_editing_restaurant(date,text,text,bigint,uuid),public.agency_editing_restaurant_briefings(date,text,text),public.agency_editing_restaurant_history(date,bigint)to authenticated;
-- Include the new portfolio and audit in the existing private transactional backup.
create or replace function public.agency_backup_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('schemaVersion',3,'portfolioVersion',1,'capturedAt',statement_timestamp(),'tables',jsonb_build_object(
    'agency_editing_tasks',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)from public.agency_editing_tasks x),
    'agency_editing_requests',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)from public.agency_editing_requests x),
    'agency_editing_audit',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)from public.agency_editing_audit x),
    'agency_editing_restaurants',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)from public.agency_editing_restaurants x),
    'agency_editing_restaurant_audit',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb)from public.agency_editing_restaurant_audit x),
    'agency_members',(select coalesce(jsonb_agg(to_jsonb(m) order by employee_id),'[]'::jsonb) from public.agency_members m),
    'agency_records',(select coalesce(jsonb_agg(to_jsonb(r) order by kind,id),'[]'::jsonb) from public.agency_records r),
    'agency_audit',(select coalesce(jsonb_agg(to_jsonb(a) order by seq),'[]'::jsonb) from public.agency_audit a),
    'agency_requests',(select coalesce(jsonb_agg(to_jsonb(q) order by actor,request_id),'[]'::jsonb) from public.agency_requests q),
    'agency_feedback',(select coalesce(jsonb_agg(to_jsonb(f) order by created_at,id),'[]'::jsonb) from public.agency_feedback f)
  ));
$$;
revoke all on function public.agency_backup_snapshot() from public,anon,authenticated;
grant execute on function public.agency_backup_snapshot() to service_role;

commit;
