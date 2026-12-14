-- Local-first rollout: new read-only RPCs; no records are changed.
begin;
create index if not exists agency_attendance_history on public.agency_records ((data->>'employee_id'),(data->>'data_hora') desc,id) where kind='pontos' and deleted_at is null;
create or replace function public.agency_attendance_page(p_start date,p_end date,p_employee text default null,p_client text default null,p_type text default null,p_page integer default 0,p_size integer default 25) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m public.agency_members; rows jsonb; total bigint; full_access boolean;
begin
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if m.employee_id is null then raise exception 'Conta não vinculada.' using errcode='42501'; end if;
 if p_start is null or p_end is null or p_start>p_end or p_page is null or p_size is null or p_page<0 or p_page>100000 or p_size<1 or p_size>100 then raise exception 'Período ou página inválidos.' using errcode='22023'; end if;
 full_access:=m.role in ('dono','gerente') or m.employee_id in ('usr-bruna-financeiro','usr-lucas');
 with matching as (
 select r.* from public.agency_records r where r.kind='pontos' and r.deleted_at is null
 and (full_access or r.data->>'employee_id'=m.employee_id)
 and (p_employee is null or r.data->>'employee_id'=p_employee)
 and (p_client is null or case when p_client='internal' then nullif(r.data->>'client_id','') is null else r.data->>'client_id'=p_client end)
 and (p_type is null or r.data->>'tipo'=p_type)
 and (r.data->>'data_hora')::timestamptz>=p_start::timestamp at time zone 'America/Sao_Paulo'
 and (r.data->>'data_hora')::timestamptz<(p_end+1)::timestamp at time zone 'America/Sao_Paulo'
 ), page as (select * from matching order by (data->>'data_hora')::timestamptz desc,id limit p_size offset p_page*p_size)
 select (select count(*) from matching),coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'id',id,'revision',revision,'data',data) order by (data->>'data_hora')::timestamptz desc,id) from page),'[]'::jsonb) into total,rows;
 return jsonb_build_object('total',total,'page',p_page,'size',p_size,'records',rows);
end $$;
create or replace function public.agency_attendance_evidence(p_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m public.agency_members; result jsonb;
begin
 select * into m from public.agency_members where user_id=auth.uid() and active;
 if m.employee_id is null then raise exception 'Conta não vinculada.' using errcode='42501'; end if;
 select jsonb_strip_nulls(jsonb_build_object('foto_url',r.data->'foto_url','photo_storage_path',r.data->'photo_storage_path','evidence_sha256',r.data->'evidence_sha256')) into result from public.agency_records r
 where r.kind='pontos' and r.id=p_id and r.deleted_at is null and (m.role in ('dono','gerente') or m.employee_id in ('usr-bruna-financeiro','usr-lucas') or r.data->>'employee_id'=m.employee_id);
 return result;
end $$;
revoke all on function public.agency_attendance_page(date,date,text,text,text,integer,integer),public.agency_attendance_evidence(text) from public,anon;
grant execute on function public.agency_attendance_page(date,date,text,text,text,integer,integer),public.agency_attendance_evidence(text) to authenticated;
-- Preserve the established team-history viewers when downloading through private Storage.
create or replace function public.agency_evidence_access(owner_folder text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.agency_members where user_id=auth.uid() and active and (user_id::text=owner_folder or role in ('dono','gerente') or employee_id in ('usr-bruna-financeiro','usr-lucas')));
$$;
commit;
