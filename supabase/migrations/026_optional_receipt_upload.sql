begin;
create or replace function public.agency_receipt_upload_ready() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.agency_members where user_id=auth.uid() and active) and exists(select 1 from storage.buckets where id='reembolso-evidencias' and not public);
$$;
revoke all on function public.agency_receipt_upload_ready() from public,anon;
grant execute on function public.agency_receipt_upload_ready() to authenticated;
create policy receipt_owner_insert on storage.objects for insert to authenticated with check(bucket_id='reembolso-evidencias' and (storage.foldername(name))[1]=auth.uid()::text and public.agency_receipt_upload_ready());
-- Owners may verify their own uploads before the reimbursement has been committed.
create policy receipt_owner_read on storage.objects for select to authenticated using(bucket_id='reembolso-evidencias' and (storage.foldername(name))[1]=auth.uid()::text and public.agency_receipt_upload_ready());
create or replace function public.agency_can_read_receipt_file(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.agency_members m join public.agency_records r on r.kind='despesas' and r.data->>'comprovante_storage_path'=p_path
 where m.user_id=auth.uid() and m.active and r.deleted_at is null and (m.role in ('dono','gerente') or m.employee_id='usr-bruna-financeiro' or r.data->>'employee_id'=m.employee_id));
$$;
create or replace function public.agency_check_receipt_upload() returns trigger language plpgsql security definer set search_path='' as $$
declare d jsonb; previous jsonb; mime text; ext text;
begin
 if new.kind<>'despesas' then return new; end if;
 if current_setting('role',true)='service_role' then return new; end if;
 d:=new.data;
 if TG_OP='UPDATE' then previous:=old.data;else select data into previous from public.agency_records where kind=new.kind and id=new.id;end if;
 if previous is not null then
 if (d->'comprovante_storage_path',d->'comprovante_sha256',d->'comprovante_size',d->'comprovante_arquivo') is not distinct from (previous->'comprovante_storage_path',previous->'comprovante_sha256',previous->'comprovante_size',previous->'comprovante_arquivo') then return new; end if;
 if previous ? 'comprovante_storage_path' or d ? 'comprovante_storage_path' then raise exception 'O comprovante original deve ser preservado.' using errcode='42501'; end if;
 end if;
 if not(d ? 'comprovante_storage_path') then
 if coalesce(d->>'comprovante_arquivo','') like 'private:reembolso-evidencias/%' then raise exception 'Arquivo privado não confirmado.';end if;return new;end if;
 mime:=substring(d->>'comprovante_arquivo' from '^private:reembolso-evidencias/[-a-zA-Z0-9_]+/(image/jpeg|application/pdf)$');ext:=case mime when 'image/jpeg' then '.jpg' else '.pdf' end;
 if auth.uid() is null or mime is null or d->>'comprovante_arquivo'<>'private:reembolso-evidencias/'||new.id||'/'||mime or coalesce(d->>'comprovante_sha256','') !~ '^[a-f0-9]{64}$' or d->>'comprovante_storage_path'<>auth.uid()::text||'/'||new.id||'/'||(d->>'comprovante_sha256')||ext or coalesce((d->>'comprovante_size')::integer,0) not between 1 and 5242880 or not exists(select 1 from storage.objects where bucket_id='reembolso-evidencias' and name=d->>'comprovante_storage_path') then raise exception 'Arquivo privado não confirmado ou sem permissão.' using errcode='42501';end if;
 return new;
end $$;
create trigger receipt_upload_guard before insert or update on public.agency_records for each row execute function public.agency_check_receipt_upload();
do $$declare definition text; guard text;begin
 select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
 guard:=$old$(nullif(d->>'comprovante_arquivo','') is not null and d->>'comprovante_arquivo' !~ '^data:(image/(jpeg|png|webp)|application/pdf);base64,[A-Za-z0-9+/=]+$')$old$;
 if position(guard in definition)=0 then raise exception 'Validação de comprovante não reconhecida.';end if;
 execute replace(definition,guard,$new$(nullif(d->>'comprovante_arquivo','') is not null and d->>'comprovante_arquivo' !~ '^data:(image/(jpeg|png|webp)|application/pdf);base64,[A-Za-z0-9+/=]+$' and d->>'comprovante_arquivo' !~ '^private:reembolso-evidencias/[-a-zA-Z0-9_]+/(image/jpeg|application/pdf)$')$new$);
end $$;
commit;
