-- Separate spam and archived support tickets from active queues without deleting history.
alter table public.console_support_tickets
  add column if not exists spam_at timestamptz,
  add column if not exists archived_at timestamptz;

create index if not exists console_support_ticket_triage
  on public.console_support_tickets (spam_at, archived_at, created_at desc);

create or replace function private.console_support_triage(p_action text, p_payload jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  gate jsonb;
  staff public.staff_members;
  target uuid;
  ticket public.console_support_tickets;
  result jsonb;
  uid uuid := auth.uid();
begin
  gate := private.console_request('self', '', 0);
  if not coalesce((gate->>'ok')::boolean, false) then return gate; end if;

  select * into staff from public.staff_members where user_id = uid and active;
  if not found or staff.role not in ('owner','support','customer_success','engineering') then
    return jsonb_build_object('ok',false,'code','access_denied');
  end if;

  if p_action = 'list' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
      into result
      from (
        select id,ticket_number,company_name,customer_name,customer_email,subject,category,
          priority,status,assigned_staff,created_at,updated_at,first_reply_at,spam_at,archived_at
        from public.console_support_tickets
        where staff.role <> 'engineering' or category = 'bug'
        order by created_at desc
        limit 200
      ) x;
    return jsonb_build_object('ok',true,'data',result);
  end if;

  if staff.role not in ('owner','support') then
    insert into public.staff_activity_log(staff_user_id,action,outcome)
      values(uid,'support_triage_'||left(coalesce(p_action,'unknown'),40),'denied');
    return jsonb_build_object('ok',false,'code','access_denied');
  end if;

  if p_action not in ('spam','archive','restore') then
    return jsonb_build_object('ok',false,'code','invalid_input');
  end if;

  begin
    target := (p_payload->>'ticket_id')::uuid;
  exception when others then
    target := null;
  end;
  if target is null then return jsonb_build_object('ok',false,'code','invalid_input'); end if;

  select * into ticket from public.console_support_tickets where id = target for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;

  if p_action = 'spam' then
    update public.console_support_tickets
      set spam_at = coalesce(spam_at,now()), archived_at = null, updated_at = now()
      where id = target returning * into ticket;
  elsif p_action = 'archive' then
    update public.console_support_tickets
      set archived_at = coalesce(archived_at,now()), updated_at = now()
      where id = target returning * into ticket;
  else
    update public.console_support_tickets
      set spam_at = null, archived_at = null, updated_at = now()
      where id = target returning * into ticket;
  end if;

  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
    values(uid,'support_triage_'||p_action,'allowed','support',target,
      jsonb_build_object('spam_at',ticket.spam_at,'archived_at',ticket.archived_at));
  return jsonb_build_object('ok',true,'data',jsonb_build_object('id',ticket.id,'spam_at',ticket.spam_at,'archived_at',ticket.archived_at));
exception when invalid_text_representation then
  return jsonb_build_object('ok',false,'code','invalid_input');
end
$function$;

revoke all on function private.console_support_triage(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.console_support_triage(text,jsonb) to authenticated;

create or replace function public.console_support_triage(p_action text, p_payload jsonb default '{}'::jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$ select private.console_support_triage(p_action,p_payload) $function$;

revoke all on function public.console_support_triage(text,jsonb) from public,anon,service_role;
grant execute on function public.console_support_triage(text,jsonb) to authenticated;
