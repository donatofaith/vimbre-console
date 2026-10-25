-- Approved by the operator: aggregate investor figures may be processed by
-- Anthropic only when an Owner requests a draft. No customer work text is used.
grant execute on function public.console_investor_ai_begin(date),private.console_investor_ai_begin(date)to authenticated;
create function private.console_investor_ai_ready()returns boolean language plpgsql security definer set search_path=''as $$
declare gate jsonb;
begin
 gate:=private.console_custom_gate('investor');
 return coalesce((gate->>'ok')::boolean,false)and exists(select 1 from public.staff_members where user_id=auth.uid()and active and role='owner');
end $$;
revoke all on function private.console_investor_ai_ready()from public,anon,service_role,console_backend;
grant execute on function private.console_investor_ai_ready()to authenticated;
create function public.console_investor_ai_ready()returns boolean language sql security invoker set search_path=''as $$select private.console_investor_ai_ready()$$;
revoke all on function public.console_investor_ai_ready()from public,anon,service_role;
grant execute on function public.console_investor_ai_ready()to authenticated;
