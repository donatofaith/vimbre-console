alter table public.console_broadcasts add column audience_value text not null default '',add column ticket_id uuid,add column link text not null default '/app/my-day',add column expires_at timestamptz,add column revision integer not null default 1,add column expected_count integer,add column send_started_at timestamptz;
create table private.console_broadcast_recipients(broadcast_id uuid not null references public.console_broadcasts(id),recipient_id uuid not null references auth.users(id) on delete cascade,company_id uuid not null,first_name text not null,company_name text not null,delivered_at timestamptz,primary key(broadcast_id,recipient_id));
alter table private.console_broadcast_recipients enable row level security;
revoke all on private.console_broadcast_recipients from public,anon,authenticated,service_role,console_backend;
-- This projection reads account metadata only and is not directly exposed.
create function private.console_audience(a text,v text) returns table(id uuid,company_id uuid,first_name text,company_name text) language sql stable security definer set search_path='' as $$
 select p.id,p.company_id,split_part(btrim(p.full_name),' ',1),c.name from public.profiles p join public.companies c on c.id=p.company_id join auth.users u on u.id=p.id
 where p.active and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<now()) and
 (a='everyone' or (a='admins' and p.role='hr_admin') or (a='company' and p.company_id::text=v) or (a='person' and p.id::text=v) or (a='plan' and exists(select 1 from public.console_billing_subscriptions s where s.company_id=p.company_id and s.plan_name=v and s.status in ('active','trialing'))));
$$;
revoke all on function private.console_audience(text,text) from public,anon,authenticated,service_role,console_backend;

create function private.console_deliver_broadcasts() returns integer language plpgsql security definer set search_path='' as $$
declare b public.console_broadcasts;r record;n integer:=0;
begin
 for b in select * from public.console_broadcasts where status='scheduled' and scheduled_at<=now() and (expires_at is null or expires_at>now()) order by scheduled_at for update skip locked limit 10 loop
  -- Membership changes revoke queued delivery rights, including removal of a sender.
  if not exists(select 1 from public.staff_members s where s.user_id=b.created_by and s.active and (s.role='owner' or (s.role='customer_success' and b.audience='company') or (s.role='support' and b.audience='person' and exists(select 1 from public.console_support_tickets t where t.id=b.ticket_id and t.customer_user_id::text=b.audience_value)))) then continue;end if;
  for r in select q.* from private.console_broadcast_recipients q join public.profiles p on p.id=q.recipient_id and p.company_id=q.company_id and p.active where q.broadcast_id=b.id and q.delivered_at is null order by q.recipient_id for update of q skip locked limit 200 loop
   insert into private.console_user_notifications(recipient_id,company_id,title,body,link,kind,source_id,expires_at)values(r.recipient_id,r.company_id,replace(replace(b.title,'{first_name}',r.first_name),'{company_name}',r.company_name),replace(replace(b.body,'{first_name}',r.first_name),'{company_name}',r.company_name),b.link,'broadcast',b.id,b.expires_at) on conflict do nothing;
   update private.console_broadcast_recipients set delivered_at=now() where broadcast_id=b.id and recipient_id=r.recipient_id;n:=n+1;
  end loop;
  if not exists(select 1 from private.console_broadcast_recipients q join public.profiles p on p.id=q.recipient_id and p.company_id=q.company_id and p.active where q.broadcast_id=b.id and q.delivered_at is null) then update public.console_broadcasts set status='sent',sent_at=now() where id=b.id;end if;
 end loop;
 return n;
end $$;
revoke all on function private.console_deliver_broadcasts() from public,anon,authenticated,service_role,console_backend;

