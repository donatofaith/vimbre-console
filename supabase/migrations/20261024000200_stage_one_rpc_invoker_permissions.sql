-- Keep the public wrapper SECURITY INVOKER. Grant only the narrow helper
-- execution needed by the wrapper; the private helper performs its own
-- confirmed identity, AAL2, active staff, and live-session checks.
grant usage on schema private to authenticated;
grant execute on function private.console_stage_one(text,jsonb) to authenticated;

create or replace function public.console_stage_one(p_action text, p_payload jsonb default '{}'::jsonb)
returns jsonb
language sql
security invoker
set search_path=''
as $$
  select private.console_stage_one(p_action, p_payload)
$$;

revoke all on function public.console_stage_one(text,jsonb) from public, anon, service_role;
grant execute on function public.console_stage_one(text,jsonb) to authenticated;

