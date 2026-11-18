-- Independent section releases. A section publish merges only that section into
-- the last live configuration and records a new immutable release snapshot.
alter table private.console_marketing_releases
  add column if not exists section text;

create or replace function private.console_marketing_release_section(
  p_section text,
  p_revision bigint,
  p_expected_release bigint
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  guard jsonb;
  actor uuid := (private.console_identity()->>'user_id')::uuid;
  current_release bigint;
  latest_draft bigint;
  draft_config jsonb;
  live_config jsonb;
  merged_config jsonb;
  new_revision bigint;
  new_release bigint;
  allowed_keys text[];
  key_name text;
begin
  guard := private.console_request('self', '', 0);
  if guard->>'ok' is distinct from 'true' then return guard; end if;

  if not exists (
    select 1 from public.staff_members
    where user_id = actor and active and removed_at is null and role = 'owner'
  ) then
    insert into public.staff_activity_log(staff_user_id, action, outcome)
      values (actor, 'marketing_section_publish', 'denied');
    return jsonb_build_object('ok', false, 'code', 'access_denied');
  end if;

  allowed_keys := case p_section
    when 'Tracking' then array['snippets']
    when 'SEO' then array['defaults','pages']
    when 'Verification' then array['verification']
    when 'Crawlers' then array['robots','sitemapExcludes']
    when 'Redirects' then array['redirects']
    else null
  end;
  if allowed_keys is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_input');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('console_marketing_draft', 0));
  select coalesce(max(id),0) into current_release from private.console_marketing_releases;
  if current_release is distinct from coalesce(p_expected_release,0) then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  select max(revision) into latest_draft
  from private.console_marketing_drafts where is_draft;
  if latest_draft is distinct from p_revision then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  select configuration into draft_config
  from private.console_marketing_drafts where revision = p_revision and is_draft;
  if draft_config is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_input');
  end if;

  select d.configuration into live_config
  from private.console_marketing_releases r
  join private.console_marketing_drafts d using (revision)
  where r.id = current_release;

  if live_config is null then
    live_config := '{}'::jsonb;
  end if;

  merged_config := live_config;
  foreach key_name in array allowed_keys loop
    if draft_config ? key_name then
      merged_config := jsonb_set(merged_config, array[key_name], draft_config->key_name, true);
    else
      merged_config := merged_config - key_name;
    end if;
  end loop;

  insert into private.console_marketing_drafts(configuration, staff_user_id, is_draft)
  values (merged_config, actor, false)
  returning revision into new_revision;

  insert into private.console_marketing_releases(revision, staff_user_id, action, section)
  values (new_revision, actor, 'publish', p_section)
  returning id into new_release;

  insert into public.staff_activity_log(staff_user_id, action, outcome, changes)
  values (actor, 'marketing_section_published', 'allowed',
    jsonb_build_object('section', p_section, 'release', new_release,
      'revision', new_revision, 'previous_release', current_release));

  return jsonb_build_object('ok', true, 'data',
    jsonb_build_object('id', new_release, 'revision', new_revision, 'section', p_section));
end;
$$;
alter function private.console_marketing_release_section(text,bigint,bigint) owner to console_backend;
revoke all on function private.console_marketing_release_section(text,bigint,bigint)
  from public, anon, service_role;
grant execute on function private.console_marketing_release_section(text,bigint,bigint)
  to authenticated;

-- Expose the authenticated RPC entry point while keeping implementation private.
create or replace function public.console_marketing_release_section(
  p_section text, p_revision bigint, p_expected_release bigint
) returns jsonb
language sql security invoker set search_path = ''
as $function$ select private.console_marketing_release_section(p_section,p_revision,p_expected_release) $function$;
revoke all on function public.console_marketing_release_section(text,bigint,bigint)
  from public, anon, service_role;
grant execute on function public.console_marketing_release_section(text,bigint,bigint)
  to authenticated;

create or replace function private.console_marketing_release(
  p_action text, p_revision bigint, p_expected_release bigint, p_snippet text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  guard jsonb;
  actor uuid := (private.console_identity()->>'user_id')::uuid;
  current_release bigint;
  new_release bigint;
  latest_draft bigint;
  release_revision bigint := p_revision;
  live_config jsonb;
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
        select r.id, r.revision, r.action, r.section, r.created_at, s.full_name as actor
        from private.console_marketing_releases r
        join public.staff_members s on s.user_id = r.staff_user_id
        order by r.id desc limit 50
      ) entry
    ), '[]'::jsonb));
  end if;
  if p_action is null or p_action not in ('publish', 'rollback', 'kill')
    or (p_action <> 'kill' and p_revision is null) then
    return jsonb_build_object('ok', false, 'code', 'invalid_input');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('console_marketing_draft', 0));
  select max(id) into current_release from private.console_marketing_releases;
  if coalesce(current_release, 0) is distinct from p_expected_release then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  if p_action = 'publish' then
    select max(revision) into latest_draft from private.console_marketing_drafts where is_draft;
    if latest_draft is distinct from p_revision then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
  elsif p_action = 'kill' then
    select d.configuration into live_config from private.console_marketing_releases r
      join private.console_marketing_drafts d using(revision) where r.id = current_release;
    if not exists(select 1 from jsonb_array_elements(coalesce(live_config->'snippets','[]'::jsonb)) item
      where item->>'id'=p_snippet and item->>'enabled'='true') then
      return jsonb_build_object('ok',false,'code','not_live');
    end if;
    live_config := jsonb_set(live_config,'{snippets}',(select jsonb_agg(
      case when item->>'id'=p_snippet then jsonb_set(item,'{enabled}','false'::jsonb) else item end order by n)
      from jsonb_array_elements(live_config->'snippets') with ordinality as s(item,n)));
    insert into private.console_marketing_drafts(configuration,staff_user_id,is_draft)
      values(live_config,actor,false) returning revision into release_revision;
  elsif not exists (select 1 from private.console_marketing_releases where revision = p_revision) then
    return jsonb_build_object('ok', false, 'code', 'invalid_input');
  end if;
  insert into private.console_marketing_releases(revision, staff_user_id, action, section)
    values (release_revision, actor, p_action, null) returning id into new_release;
  insert into public.staff_activity_log(staff_user_id, action, outcome, changes)
    values (actor, 'marketing_' || p_action, 'allowed',
      jsonb_build_object('release', new_release, 'revision', release_revision, 'previous_release', current_release, 'snippet', p_snippet));
  return jsonb_build_object('ok', true, 'data', jsonb_build_object('id', new_release, 'revision', release_revision));
end;
$$;
alter function private.console_marketing_release(text,bigint,bigint,text) owner to console_backend;
