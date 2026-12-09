-- Comprovante opcional; mantem validacao do arquivo quando informado.
begin;
do $optional_receipt$
declare definition text; old_guard text; new_guard text;
begin
  select replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'') into definition;
  old_guard := $old$coalesce(d->>'comprovante_arquivo','') !~ '^data:(image/(jpeg|png|webp)|application/pdf);base64,[A-Za-z0-9+/=]+$'$old$;
  new_guard := $new$(nullif(d->>'comprovante_arquivo','') is not null and d->>'comprovante_arquivo' !~ '^data:(image/(jpeg|png|webp)|application/pdf);base64,[A-Za-z0-9+/=]+$')$new$;
  if position(new_guard in definition)>0 then return; end if;
  if position(old_guard in definition)=0 then raise exception 'Validacao de comprovante nao reconhecida; nenhuma alteracao aplicada.'; end if;
  definition := replace(definition,old_guard,new_guard);
  definition := replace(definition,'Valor, descrição e comprovante válidos são obrigatórios.','Informe valor e descrição válidos. O comprovante é opcional; quando anexado, deve ser imagem ou PDF válido.');
  execute definition;
end;
$optional_receipt$;
commit;
