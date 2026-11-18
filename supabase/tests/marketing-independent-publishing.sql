-- Verify section publishing is available and limited to supported configuration areas.
do $$
declare
  definition text;
begin
  select pg_get_functiondef(p.oid) into definition
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='private' and p.proname='console_marketing_release_section';
  if definition is null then raise exception 'section publishing function missing'; end if;
  if position('Tracking' in definition)=0 or position('Redirects' in definition)=0 then
    raise exception 'section allowlist is incomplete';
  end if;
  if position('pg_advisory_xact_lock' in definition)=0 then
    raise exception 'section publishing is not serialized';
  end if;
end;
$$;
