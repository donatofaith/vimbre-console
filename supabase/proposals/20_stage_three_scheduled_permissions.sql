CREATE OR REPLACE FUNCTION private.console_deliver_broadcasts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.console_broadcasts;r record;n integer:=0;
begin
 for b in select * from public.console_broadcasts where status='scheduled' and scheduled_at<=now() and (expires_at is null or expires_at>now()) order by scheduled_at for update skip locked limit 10 loop
  -- Membership changes revoke queued delivery rights, including removal of a sender.
  if not exists(select 1 from public.staff_members s where s.user_id=coalesce(b.confirmed_by,b.created_by) and s.active and private.console_custom_allows(s.user_id,'messages') and (s.role='owner' or (s.role='customer_success' and b.audience='company') or (s.role='support' and b.audience='person' and exists(select 1 from public.console_support_tickets t where t.id=b.ticket_id and t.customer_user_id::text=b.audience_value)))) then continue;end if;
  for r in select q.* from private.console_broadcast_recipients q join public.profiles p on p.id=q.recipient_id and p.company_id=q.company_id and p.active where q.broadcast_id=b.id and q.delivered_at is null order by q.recipient_id for update of q skip locked limit 200 loop
   insert into private.console_user_notifications(recipient_id,company_id,title,body,link,kind,source_id,expires_at)values(r.recipient_id,r.company_id,replace(replace(b.title,'{first_name}',r.first_name),'{company_name}',r.company_name),replace(replace(b.body,'{first_name}',r.first_name),'{company_name}',r.company_name),b.link,'broadcast',b.id,b.expires_at) on conflict do nothing;
   update private.console_broadcast_recipients set delivered_at=now() where broadcast_id=b.id and recipient_id=r.recipient_id;n:=n+1;
  end loop;
  if not exists(select 1 from private.console_broadcast_recipients q join public.profiles p on p.id=q.recipient_id and p.company_id=q.company_id and p.active where q.broadcast_id=b.id and q.delivered_at is null) then update public.console_broadcasts set status='sent',sent_at=now() where id=b.id;end if;
 end loop;
 return n;
end $function$;
