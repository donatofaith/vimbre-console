-- Roll back a section release without reverting unrelated sections published later.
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
  target_config jsonb;
  target_section text;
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
  select coalesce(max(id),0) into current_release from private.console_marketing_releases;
  if current_release is distinct from coalesce(p_expected_release,0) then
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
    target_section := 'Tracking';
  elsif p_action = 'rollback' then
    select r.section, d.configuration into target_section, target_config
    from private.console_marketing_releases r
    join private.console_marketing_drafts d using(revision)
    where r.revision = p_revision
    order by r.id desc limit 1;
    if target_config is null then
      return jsonb_build_object('ok', false, 'code', 'invalid_input');
    end if;
    if target_section is not null then
      allowed_keys := case target_section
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
      select d.configuration into live_config
      from private.console_marketing_releases r
      join private.console_marketing_drafts d using(revision)
      where r.id = current_release;
      live_config := coalesce(live_config, '{}'::jsonb);
      foreach key_name in array allowed_keys loop
        if target_config ? key_name then
          live_config := jsonb_set(live_config, array[key_name], target_config->key_name, true);
        else
          live_config := live_config - key_name;
        end if;
      end loop;
      insert into private.console_marketing_drafts(configuration,staff_user_id,is_draft)
        values(live_config,actor,false) returning revision into release_revision;
    end if;
  end if;

  insert into private.console_marketing_releases(revision, staff_user_id, action, section)
    values (release_revision, actor, p_action, target_section) returning id into new_release;
  insert into public.staff_activity_log(staff_user_id, action, outcome, changes)
    values (actor, 'marketing_' || p_action, 'allowed',
      jsonb_build_object('release', new_release, 'revision', release_revision,
        'previous_release', current_release, 'snippet', p_snippet, 'section', target_section));
  return jsonb_build_object('ok', true, 'data',
    jsonb_build_object('id', new_release, 'revision', release_revision, 'section', target_section));
end;
$$;
alter function private.console_marketing_release(text,bigint,bigint,text) owner to console_backend;
