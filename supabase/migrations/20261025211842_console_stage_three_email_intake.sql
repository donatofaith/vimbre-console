create table private.console_inbound_receipts(message_hash text primary key check(message_hash~'^[a-f0-9]{64}$'),sender_email text not null,ticket_id uuid not null references public.console_support_tickets(id),received_at timestamptz not null default now());
create index console_inbound_sender_idx on private.console_inbound_receipts(sender_email,received_at);
alter table private.console_inbound_receipts enable row level security;
revoke all on private.console_inbound_receipts from public,anon,authenticated,service_role,console_backend;
create function private.console_support_inbound(p_payload jsonb)returns jsonb language plpgsql security definer set search_path=''as $$
declare p public.profiles;t public.console_support_tickets;sender text:=lower(btrim(p_payload->>'from'));event text:=p_payload->>'message_hash';target uuid;mid uuid;
begin
 if auth.jwt()->>'role'is distinct from 'service_role'then raise insufficient_privilege;end if;
 if coalesce(event,'')!~'^[a-f0-9]{64}$'or coalesce(sender,'')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'or length(sender)>254 or length(btrim(coalesce(p_payload->>'body','')))not between 1 and 10000 or length(btrim(coalesce(p_payload->>'subject','')))not between 1 and 200 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 perform pg_advisory_xact_lock(hashtextextended(event,0));
 if exists(select 1 from private.console_inbound_receipts where message_hash=event)then return jsonb_build_object('ok',true,'duplicate',true);end if;
 perform pg_advisory_xact_lock(hashtextextended(sender,0));
 if(select count(*)from private.console_inbound_receipts where sender_email=sender and received_at>now()-interval '24 hours')>=10 then return jsonb_build_object('ok',false,'code','rate_limited');end if;
 select pr.*into p from public.profiles pr join auth.users au on au.id=pr.id where lower(au.email)=sender and lower(pr.email)=sender and pr.active and au.email_confirmed_at is not null and(au.banned_until is null or au.banned_until<now());
 if not found or exists(select 1 from private.console_company_access where company_id=p.company_id)then return jsonb_build_object('ok',false,'code','sender_unavailable');end if;
 if nullif(p_payload->>'ticket_id','')is not null then
  select *into t from public.console_support_tickets where id=(p_payload->>'ticket_id')::uuid and customer_user_id=p.id and company_id=p.company_id for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;target:=t.id;
  update public.console_support_tickets set status='open',updated_at=now()where id=target;
 else
  insert into public.console_support_tickets(company_id,company_name,customer_user_id,customer_name,customer_email,subject)select p.company_id,c.name,p.id,p.full_name,sender,btrim(p_payload->>'subject')from public.companies c where c.id=p.company_id returning id into target;
 end if;
 insert into public.console_ticket_messages(ticket_id,sender_kind,body)values(target,'customer',btrim(p_payload->>'body'))returning id into mid;
 insert into private.console_inbound_receipts(message_hash,sender_email,ticket_id)values(event,sender,target);
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(null,'customer_support_email','allowed','support',target);
 return jsonb_build_object('ok',true);
exception when invalid_text_representation or check_violation then return jsonb_build_object('ok',false,'code','invalid_input');end $$;
revoke all on function private.console_support_inbound(jsonb)from public,anon,authenticated,console_backend;grant execute on function private.console_support_inbound(jsonb)to service_role;
create function public.console_support_inbound(p_payload jsonb)returns jsonb language sql security invoker set search_path=''as $$select private.console_support_inbound(p_payload)$$;
revoke all on function public.console_support_inbound(jsonb)from public,anon,authenticated;grant execute on function public.console_support_inbound(jsonb)to service_role;
