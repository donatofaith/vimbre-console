-- Staged production proposal. Apply only after isolated regression and review.
-- Existing private routines run as their table owner; do not FORCE RLS.
alter table private.oauth_signup_pending enable row level security;
alter table private.console_contact_preferences enable row level security;
alter table private.console_marketing_email_queue enable row level security;

-- The storage predicate is read-only. It never creates, revives or extends
-- a Console session. A normal successful Console touch maintains activity.
create or replace function private.console_finance_allowed() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((
    select (identity->>'confirmed')::boolean
       and (identity->>'valid')::boolean
       and identity->>'aal'='aal2'
       and exists (
         select 1 from public.staff_members m
         join public.staff_console_sessions s on s.user_id=m.user_id
         where m.user_id=(identity->>'user_id')::uuid
           and m.active and m.removed_at is null
           and m.role in ('owner','finance')
           and s.session_id=(identity->>'session_id')::uuid
           and not s.revoked and s.last_activity_at>now()-interval '2 hours'
       )
    from (select private.console_identity() identity) verified
  ),false)
$$;
revoke all on function private.console_finance_allowed() from public,anon,service_role;
grant execute on function private.console_finance_allowed() to authenticated;
