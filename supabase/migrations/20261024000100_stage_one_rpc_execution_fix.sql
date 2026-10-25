-- Stage One RPC execution fix.
-- The helper performs its own verified staff, MFA, and live-session checks.
-- SECURITY DEFINER is required here so authenticated callers can reach the
-- private helper; the public wrapper itself accepts no privileged shortcut.
create or replace function public.console_stage_one(p_action text, p_payload jsonb default '{}'::jsonb)
returns jsonb
language sql
security definer
set search_path=''
as $$
  select private.console_stage_one(p_action, p_payload)
$$;

revoke all on function public.console_stage_one(text,jsonb) from public, anon, service_role;
grant execute on function public.console_stage_one(text,jsonb) to authenticated;

