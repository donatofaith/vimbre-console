-- Keep published state separate from drafts. Each release points to an immutable revision.
create table private.console_marketing_releases (
  id bigint generated always as identity primary key,
  revision bigint not null references private.console_marketing_drafts(revision),
  staff_user_id uuid not null references public.staff_members(user_id),
  created_at timestamptz not null default now()
);
alter table private.console_marketing_releases enable row level security;
revoke all on private.console_marketing_releases from public, anon, authenticated, service_role;
grant select, insert on private.console_marketing_releases to console_backend;
grant usage on sequence private.console_marketing_releases_id_seq to console_backend;
create policy console_marketing_release_read on private.console_marketing_releases
  for select to console_backend using (true);
create policy console_marketing_release_append on private.console_marketing_releases
  for insert to console_backend with check (staff_user_id = auth.uid());

-- This read exposes only published configuration, never draft metadata or staff identity.
create function private.website_marketing_release() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select d.configuration
    from private.console_marketing_releases r
    join private.console_marketing_drafts d using (revision)
    order by r.id desc limit 1
  ), '{}'::jsonb)
$$;
alter function private.website_marketing_release() owner to console_backend;

create function public.website_marketing_release() returns jsonb
language sql stable security definer set search_path = ''
as $$select private.website_marketing_release()$$;
alter function public.website_marketing_release() owner to console_backend;
revoke all on function private.website_marketing_release(), public.website_marketing_release()
  from public, anon, authenticated, service_role;
grant execute on function public.website_marketing_release() to service_role;

create function private.console_marketing_release(
  p_action text, p_revision bigint, p_expected_release bigint
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  guard jsonb;
  actor uuid := auth.uid();
  current_release bigint;
  new_release bigint;
  latest_draft bigint;
begin
  guard := private.console_request('self', '', 0);
  if guard->>'ok' is distinct from 'true' then return guard; end if;
  if not exists (
    select 1 from public.staff_members
    where user_id = actor and active and removed_at is null and role = 'owner'
  ) then
    insert into public.staff_activity_log(staff_user_id, action, outcome)
      values (actor, 'marketing_release_access', 'denied');
    return jsonb_build_object('ok', false, 'code', 'access_denied');
  end if;
  if p_action = 'history' then
    return jsonb_build_object('ok', true, 'data', coalesce((
      select jsonb_agg(to_jsonb(entry) order by entry.id desc) from (
        select r.id, r.revision, r.created_at, s.full_name as actor
        from private.console_marketing_releases r
        join public.staff_members s on s.user_id = r.staff_user_id
        order by r.id desc limit 50
      ) entry
    ), '[]'::jsonb));
  end if;
  if p_action is null or p_action not in ('publish', 'rollback') or p_revision is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_input');
  end if;

  -- Serialize releases and draft saves, and refuse a stale staff session's changes.
  perform pg_advisory_xact_lock(hashtextextended('console_marketing_draft', 0));
  select max(id) into current_release from private.console_marketing_releases;
  if coalesce(current_release, 0) is distinct from p_expected_release then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  if p_action = 'publish' then
    select max(revision) into latest_draft from private.console_marketing_drafts;
    if latest_draft is distinct from p_revision then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
  elsif not exists (select 1 from private.console_marketing_releases where revision = p_revision) then
    return jsonb_build_object('ok', false, 'code', 'invalid_input');
  end if;

  insert into private.console_marketing_releases(revision, staff_user_id)
    values (p_revision, actor) returning id into new_release;
  insert into public.staff_activity_log(staff_user_id, action, outcome, changes)
    values (actor, 'marketing_' || p_action, 'allowed',
      jsonb_build_object('release', new_release, 'revision', p_revision, 'previous_release', current_release));
  return jsonb_build_object('ok', true, 'data', jsonb_build_object('id', new_release, 'revision', p_revision));
end;
$$;
alter function private.console_marketing_release(text,bigint,bigint) owner to console_backend;

create function public.console_marketing_release(
  p_action text, p_revision bigint default null, p_expected_release bigint default null
) returns jsonb language sql security invoker set search_path = ''
as $$select private.console_marketing_release(p_action,p_revision,p_expected_release)$$;
revoke all on function private.console_marketing_release(text,bigint,bigint),
  public.console_marketing_release(text,bigint,bigint) from public,anon,service_role;
grant execute on function private.console_marketing_release(text,bigint,bigint),
  public.console_marketing_release(text,bigint,bigint) to authenticated;
