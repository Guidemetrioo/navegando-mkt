-- Feedback central privado. Execute depois de 009. Nao remove dados existentes.
begin;

create table if not exists public.agency_feedback (
  id uuid primary key,
  author_id uuid not null,
  employee_id text not null,
  employee_name text not null,
  client_id text not null,
  client_name text not null,
  description text not null check (length(description) between 1 and 10000),
  screenshot_name text not null check (length(screenshot_name) between 1 and 200),
  screenshot_data_url text not null check (octet_length(screenshot_data_url) <= 1400000),
  created_at timestamptz not null default now()
);
create index if not exists agency_feedback_created_idx on public.agency_feedback(created_at desc,id desc);
alter table public.agency_feedback enable row level security;
revoke all on public.agency_feedback from public,anon,authenticated;
grant select on public.agency_feedback to authenticated;
grant all on public.agency_feedback to service_role;

create or replace function public.agency_feedback_is_reviewer() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.agency_members
    where user_id=auth.uid() and active and employee_id='usr-guilherme');
$$;
revoke all on function public.agency_feedback_is_reviewer() from public,anon;
grant execute on function public.agency_feedback_is_reviewer() to authenticated;
drop policy if exists feedback_guilherme_read on public.agency_feedback;
create policy feedback_guilherme_read on public.agency_feedback for select to authenticated
  using(public.agency_feedback_is_reviewer());

create or replace function public.agency_feedback_submit(
  p_id uuid,p_client_id text,p_description text,p_screenshot_name text,p_screenshot_data_url text
) returns uuid
language plpgsql security definer set search_path='' as $$
declare m public.agency_members; client_name text; image_bytes bytea; image_type text; existing public.agency_feedback;
begin
  select * into m from public.agency_members where user_id=auth.uid() and active;
  if m.employee_id is null then raise exception 'Conta sem acesso ativo.' using errcode='42501'; end if;
  if p_id is null or nullif(btrim(p_description),'') is null or length(p_description)>10000
     or nullif(btrim(p_screenshot_name),'') is null or length(p_screenshot_name)>200 then
    raise exception 'Preencha restaurante, descricao e print.'; end if;
  select r.data->>'nome' into client_name from public.agency_records r
    where r.kind='clients' and r.id=p_client_id and r.deleted_at is null;
  if client_name is null then raise exception 'Restaurante nao encontrado.'; end if;
  if p_screenshot_data_url is null or octet_length(p_screenshot_data_url)>1400000
     or p_screenshot_data_url !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'Print invalido. Envie PNG, JPG ou WebP de ate 1 MB.'; end if;
  image_type:=split_part(split_part(p_screenshot_data_url,';',1),'/',2);
  image_bytes:=decode(split_part(p_screenshot_data_url,',',2),'base64');
  if octet_length(image_bytes) not between 12 and 1048576
     or not (
       (image_type='png' and substring(image_bytes from 1 for 8)=decode('89504e470d0a1a0a','hex'))
       or (image_type='jpeg' and substring(image_bytes from 1 for 3)=decode('ffd8ff','hex'))
       or (image_type='webp' and substring(image_bytes from 1 for 4)=decode('52494646','hex') and substring(image_bytes from 9 for 4)=decode('57454250','hex'))
     ) then raise exception 'O arquivo nao e um print valido de ate 1 MB.'; end if;
  insert into public.agency_feedback(id,author_id,employee_id,employee_name,client_id,client_name,description,screenshot_name,screenshot_data_url)
    values(p_id,auth.uid(),m.employee_id,coalesce(m.employee->>'nome',m.employee_id),p_client_id,client_name,btrim(p_description),btrim(p_screenshot_name),p_screenshot_data_url)
    on conflict(id) do nothing;
  if not found then
    select * into existing from public.agency_feedback where id=p_id;
    if existing.author_id is distinct from auth.uid() or existing.client_id is distinct from p_client_id
       or existing.description is distinct from btrim(p_description) or existing.screenshot_name is distinct from btrim(p_screenshot_name)
       or existing.screenshot_data_url is distinct from p_screenshot_data_url then
      raise exception 'Identificador de envio reutilizado com outro conteudo.' using errcode='22023';
    end if;
    return p_id;
  end if;
  insert into public.agency_audit(actor,kind,record_id,action,after_data)
    values(auth.uid(),'feedback',p_id::text,'create',jsonb_build_object('id',p_id,'employee_id',m.employee_id,'client_id',p_client_id));
  return p_id;
end $$;
revoke all on function public.agency_feedback_submit(uuid,text,text,text,text) from public,anon;
grant execute on function public.agency_feedback_submit(uuid,text,text,text,text) to authenticated;

-- Include private submissions and their prints in the same transactional encrypted backup.
create or replace function public.agency_backup_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('schemaVersion',3,'capturedAt',statement_timestamp(),'tables',jsonb_build_object(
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
