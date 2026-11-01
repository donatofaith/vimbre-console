-- Customers close their own conversations; staff replies and customer replies
-- maintain the queue automatically. No staff access or session guards change.
create function private.customer_support_state(p_ticket uuid,p_close boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); t public.console_support_tickets;
begin
 if u is null then return jsonb_build_object('ok',false,'code','sign_in');end if;
 if p_close is null then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 select * into t from public.console_support_tickets where id=p_ticket and customer_user_id=u
 and exists(select 1 from public.profiles p join auth.users a on a.id=p.id
 where p.id=u and p.company_id=console_support_tickets.company_id and p.active
 and a.email_confirmed_at is not null and(a.banned_until is null or a.banned_until<now())) for update;
 if not found then return jsonb_build_object('ok',false,'code','access_denied');end if;
 if (p_close and t.status<>'resolved')or(not p_close and t.status='resolved')then
  update public.console_support_tickets set status=case when p_close then 'resolved' else 'open' end,updated_at=now() where id=t.id;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id,changes)
  values(null,case when p_close then 'customer_support_closed'else 'customer_support_reopened'end,'allowed','support',t.id,jsonb_build_object('customer_id',u,'old_status',t.status,'new_status',case when p_close then 'resolved'else 'open'end));
 end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function private.customer_support_state(uuid,boolean) from public,anon,service_role,console_backend;
grant execute on function private.customer_support_state(uuid,boolean) to authenticated;
create function public.customer_support_state(p_ticket uuid,p_close boolean) returns jsonb
language sql security invoker set search_path='' as $$select private.customer_support_state(p_ticket,p_close)$$;
revoke all on function public.customer_support_state(uuid,boolean) from public,anon,service_role;
grant execute on function public.customer_support_state(uuid,boolean) to authenticated;

create function private.support_customer_closure_guard() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.status='resolved'and old.status is distinct from new.status
 and (old.customer_user_id is null or auth.uid() is distinct from old.customer_user_id)then
  raise insufficient_privilege using message='Only the customer can close this conversation';
 end if;
 return new;
end $$;
revoke all on function private.support_customer_closure_guard() from public,anon,authenticated,service_role,console_backend;
create trigger support_customer_closure_guard before update of status on public.console_support_tickets
for each row execute function private.support_customer_closure_guard();

create function private.support_customer_reply_reopens() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.sender_kind='customer'then
  update public.console_support_tickets set status='open',updated_at=now()
  where id=new.ticket_id and status in('waiting_customer','resolved');
 end if;
 return new;
end $$;
revoke all on function private.support_customer_reply_reopens() from public,anon,authenticated,service_role,console_backend;
create trigger support_customer_reply_reopens after insert on public.console_ticket_messages
for each row execute function private.support_customer_reply_reopens();
