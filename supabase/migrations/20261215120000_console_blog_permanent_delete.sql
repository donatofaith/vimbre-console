-- Permanent deletion for owner-managed blog articles.
-- Keep uploaded storage objects intact: article images may be shared by other posts.
create or replace function private.console_website_delete(p_id uuid, p_revision integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  gate jsonb;
  staff_role text;
  current_revision integer;
  deleted_id uuid;
begin
  gate := private.console_request('self', '', 0);
  if not coalesce((gate->>'ok')::boolean, false) then
    return gate;
  end if;

  select role into staff_role
  from public.staff_members
  where user_id = auth.uid() and active;

  if staff_role is distinct from 'owner'
     or not exists (
       select 1 from public.staff_permissions
       where role = staff_role and page = 'blog' and access = 'full'
     ) then
    insert into public.staff_activity_log(staff_user_id, action, outcome)
    values (auth.uid(), 'website_delete', 'denied');
    return jsonb_build_object('ok', false, 'code', 'access_denied');
  end if;

  select revision into current_revision
  from private.website_posts
  where id = p_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if current_revision is distinct from p_revision then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  delete from private.website_posts
  where id = p_id
  returning id into deleted_id;

  insert into public.staff_activity_log(staff_user_id, action, outcome, target_type, target_id)
  values (auth.uid(), 'website_delete', 'allowed', 'blog', deleted_id);

  return jsonb_build_object('ok', true, 'data', jsonb_build_object('id', deleted_id));
end
$function$;

create or replace function public.console_website_delete(p_id uuid, p_revision integer)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select private.console_website_delete(p_id, p_revision)
$function$;

revoke all on function private.console_website_delete(uuid, integer) from public, anon, authenticated;
revoke all on function public.console_website_delete(uuid, integer) from public, anon;
grant execute on function public.console_website_delete(uuid, integer) to authenticated;
