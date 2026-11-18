-- Section rollback restores only the selected section.
do $$
declare
  definition text;
begin
  select pg_get_functiondef(p.oid) into definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='private' and p.proname='console_marketing_release';
  if definition is null then raise exception 'marketing release function missing'; end if;
  if position('target_section' in definition)=0 or position('foreach key_name' in lower(definition))=0 then
    raise exception 'section-scoped rollback merge is missing';
  end if;
end;
$$;
