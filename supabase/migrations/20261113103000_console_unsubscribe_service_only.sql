-- Public unsubscribe is exclusively mediated by the verified Edge Function.
-- A direct anonymous Data API call must not change another user's preferences.
revoke all on function public.console_unsubscribe(text) from public, anon, authenticated;
grant execute on function public.console_unsubscribe(text) to service_role;
