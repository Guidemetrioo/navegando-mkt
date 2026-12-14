-- Private file storage. No existing attachments are moved by installing this migration.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('reembolso-evidencias','reembolso-evidencias',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf']) on conflict(id) do nothing;
create or replace function public.agency_can_read_receipt_file(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.agency_members m join public.agency_records r on r.kind='despesas' and r.id=split_part(p_path,'/',1)
 where m.user_id=auth.uid() and m.active and r.deleted_at is null and (m.role in ('dono','gerente') or m.employee_id='usr-bruna-financeiro' or r.data->>'employee_id'=m.employee_id));
$$;
revoke all on function public.agency_can_read_receipt_file(text) from public,anon;
grant execute on function public.agency_can_read_receipt_file(text) to authenticated;
create policy receipt_private_read on storage.objects for select to authenticated using(bucket_id='reembolso-evidencias' and public.agency_can_read_receipt_file(name));
-- Only the controlled migration/service process can write; app users cannot overwrite files.
create or replace function public.agency_externalize_receipt(p_id text,p_expected bigint,p_original_hash text,p_path text,p_sha256 text,p_size integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.agency_records; updated jsonb; mime text; reference text;
begin
 select * into r from public.agency_records where kind='despesas' and id=p_id for update;
 if r.id is null then raise exception 'Comprovante não encontrado.'; end if;
 if r.data->>'comprovante_storage_path'=p_path then return jsonb_build_object('saved',true,'already_applied',true); end if;
 if p_expected is null or r.revision<>p_expected or md5(r.data->>'comprovante_arquivo') is distinct from p_original_hash then raise exception 'Comprovante alterado; migração cancelada.' using errcode='40001'; end if;
 mime:=substring(r.data->>'comprovante_arquivo' from '^data:(image/(jpeg|png|webp)|application/pdf);base64,');
 if p_path is null or p_sha256 is null or p_size is null or mime is null or p_sha256 !~ '^[a-f0-9]{64}$' or p_path<>(p_id||'/'||p_sha256||(case mime when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' else '.pdf' end)) or p_size<1 or p_size>5242880 then raise exception 'Arquivo inválido.'; end if;
 if not exists(select 1 from storage.objects where bucket_id='reembolso-evidencias' and name=p_path) then raise exception 'Arquivo ainda não armazenado.'; end if;
 reference:='private:reembolso-evidencias/'||p_id||'/'||mime;
 updated:=r.data||jsonb_build_object('comprovante_arquivo',reference,'comprovante_storage_path',p_path,'comprovante_sha256',p_sha256,'comprovante_size',p_size);
 update public.agency_records set data=updated,revision=revision+1,updated_at=clock_timestamp() where kind='despesas' and id=p_id;
 -- Relocate identical historical bytes too, preserving their content through the same immutable reference.
 update public.agency_audit set before_data=before_data||jsonb_build_object('comprovante_arquivo',reference,'comprovante_storage_path',p_path,'comprovante_sha256',p_sha256) where kind='despesas' and record_id=p_id and before_data->>'comprovante_arquivo'=r.data->>'comprovante_arquivo';
 update public.agency_audit set after_data=after_data||jsonb_build_object('comprovante_arquivo',reference,'comprovante_storage_path',p_path,'comprovante_sha256',p_sha256) where kind='despesas' and record_id=p_id and after_data->>'comprovante_arquivo'=r.data->>'comprovante_arquivo';
 insert into public.agency_audit(actor,kind,record_id,action,before_data,after_data) values('00000000-0000-0000-0000-000000000000','despesas',p_id,'receipt_storage_migration',updated,updated);
 return jsonb_build_object('saved',true);
end $$;
revoke all on function public.agency_externalize_receipt(text,bigint,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.agency_externalize_receipt(text,bigint,text,text,text,integer) to service_role;
commit;
