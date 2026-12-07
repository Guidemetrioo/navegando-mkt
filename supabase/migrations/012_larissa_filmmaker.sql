-- Permite escalar Larissa (usr-larissa) como filmmaker nas gravações mantendo seu cargo de gerente.
begin;

update public.agency_members
set employee = coalesce(employee, '{}'::jsonb) || '{"funcoes_producao": ["filmmaker"]}'::jsonb
where employee_id = 'usr-larissa';

commit;
