grant create on schema private to console_backend;
-- Marketing configuration is isolated from customer workspace data.
create table private.console_marketing_drafts (
  revision bigint generated always as identity primary key,
  configuration jsonb not null check (
    jsonb_typeof(configuration) = 'object'
    and octet_length(configuration::text) <= 262144
  ),
  is_draft boolean not null default true,
  staff_user_id uuid not null references public.staff_members(user_id),
  created_at timestamptz not null default now()
);
alter table private.console_marketing_drafts enable row level security;
revoke all on private.console_marketing_drafts from public, anon, authenticated, service_role;
grant select, insert on private.console_marketing_drafts to console_backend;
grant usage on sequence private.console_marketing_drafts_revision_seq to console_backend;
create policy console_marketing_draft_read on private.console_marketing_drafts
  for select to console_backend using (true);
create policy console_marketing_draft_append on private.console_marketing_drafts
  for insert to console_backend with check (staff_user_id = (private.console_identity()->>'user_id')::uuid);

create function private.console_marketing_draft(
  p_action text, p_revision bigint, p_configuration jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  guard jsonb;
  current_draft private.console_marketing_drafts;
  actor uuid := (private.console_identity()->>'user_id')::uuid;
begin
  guard := private.console_request('self', '', 0);
  if guard->>'ok' is distinct from 'true' then return guard; end if;
  if not exists (
    select 1 from public.staff_members
    where user_id = actor and active and removed_at is null and role = 'owner'
  ) then
    insert into public.staff_activity_log(staff_user_id, action, outcome)
      values (actor, 'marketing_draft_access', 'denied');
    return jsonb_build_object('ok', false, 'code', 'access_denied');
  end if;

  if p_action = 'save' then
    if p_configuration is null or jsonb_typeof(p_configuration) <> 'object'
      or octet_length(p_configuration::text) > 262144 then
      return jsonb_build_object('ok', false, 'code', 'invalid_input');
    end if;
    perform pg_advisory_xact_lock(hashtextextended('console_marketing_draft', 0));
  elsif p_action is distinct from 'get' then
    return jsonb_build_object('ok', false, 'code', 'invalid_input');
  end if;

  select * into current_draft from private.console_marketing_drafts where is_draft
    order by revision desc limit 1;
  if p_action = 'save' then
    if coalesce(current_draft.revision, 0) is distinct from p_revision then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    insert into private.console_marketing_drafts(configuration, staff_user_id)
      values (p_configuration, actor) returning * into current_draft;
    insert into public.staff_activity_log(staff_user_id, action, outcome, changes)
      values (actor, 'marketing_draft_saved', 'allowed', jsonb_build_object('revision', current_draft.revision));
  end if;
  return jsonb_build_object('ok', true, 'data', jsonb_build_object(
    'revision', coalesce(current_draft.revision, 0),
    'configuration', coalesce(current_draft.configuration, '{}'::jsonb)
  ));
end;
$$;
alter function private.console_marketing_draft(text,bigint,jsonb) owner to console_backend;

create function public.console_marketing_draft(
  p_action text, p_revision bigint default null, p_configuration jsonb default null
) returns jsonb language sql security invoker set search_path = ''
as $$select private.console_marketing_draft(p_action,p_revision,p_configuration)$$;
revoke all on function private.console_marketing_draft(text,bigint,jsonb),
  public.console_marketing_draft(text,bigint,jsonb) from public,anon,service_role;
grant execute on function private.console_marketing_draft(text,bigint,jsonb),
  public.console_marketing_draft(text,bigint,jsonb) to authenticated;


revoke create on schema private from console_backend;
