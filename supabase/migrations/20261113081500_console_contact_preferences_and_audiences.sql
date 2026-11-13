-- Console broadcast preferences. Email defaults to disabled for every historical message.
create table if not exists private.console_contact_preferences(
 user_id uuid primary key references auth.users(id) on delete cascade,
 email_consent text not null default 'not_subscribed' check (email_consent in ('subscribed','not_subscribed','unsubscribed')),
 source text not null default 'none', opted_in_at timestamptz, unsubscribed_at timestamptz,
 cookie_analytics text not null default 'unknown' check(cookie_analytics in ('unknown','accepted','declined')),
 cookie_ads text not null default 'unknown' check(cookie_ads in ('unknown','accepted','declined')),
 unsubscribe_token text unique not null default encode(gen_random_bytes(32),'hex'),
 updated_at timestamptz not null default now()
);
revoke all on private.console_contact_preferences from public,anon,authenticated;
alter table public.console_broadcasts add column if not exists email_enabled boolean not null default false;

create or replace function public.console_contact_preferences(p_action text,p_value text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); p private.console_contact_preferences;
begin
 if u is null or auth.jwt()->>'role' <> 'authenticated' then return jsonb_build_object('ok',false,'code','sign_in'); end if;
 if not exists(select 1 from auth.users a where a.id=u and a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until<now())) then return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_action='read' then
  select * into p from private.console_contact_preferences where user_id=u;
  return jsonb_build_object('ok',true,'data',jsonb_build_object('email_consent',coalesce(p.email_consent,'not_subscribed'),'cookie_analytics',coalesce(p.cookie_analytics,'unknown'),'cookie_ads',coalesce(p.cookie_ads,'unknown')));
 elsif p_action in ('subscribe','unsubscribe') then
  insert into private.console_contact_preferences(user_id,email_consent,source,opted_in_at,unsubscribed_at,updated_at)
  values(u,case when p_action='subscribe' then 'subscribed' else 'unsubscribed' end,'account_settings',case when p_action='subscribe' then now() end,case when p_action='unsubscribe' then now() end,now())
  on conflict(user_id) do update set
  email_consent=excluded.email_consent,source=excluded.source,
  opted_in_at=case when p_action='subscribe' then now() else private.console_contact_preferences.opted_in_at end,
  unsubscribed_at=case when p_action='unsubscribe' then now() else null end, updated_at=now();
 elsif p_action in ('analytics_cookies','advertising_cookies') and p_value in ('accepted','declined') then
  insert into private.console_contact_preferences(user_id,cookie_analytics,cookie_ads,updated_at)
  values(u,case when p_action='analytics_cookies' then p_value else 'unknown' end,case when p_action='advertising_cookies' then p_value else 'unknown' end,now())
  on conflict(user_id) do update set
  cookie_analytics=case when p_action='analytics_cookies' then p_value else private.console_contact_preferences.cookie_analytics end,
  cookie_ads=case when p_action='advertising_cookies' then p_value else private.console_contact_preferences.cookie_ads end,updated_at=now();
 else return jsonb_build_object('ok',false,'code','invalid_input');end if;
 return jsonb_build_object('ok',true,'data',jsonb_build_object('email_consent',(select email_consent from private.console_contact_preferences where user_id=u)));
end $$;
revoke all on function public.console_contact_preferences(text,text) from public,anon;
grant execute on function public.console_contact_preferences(text,text) to authenticated;

create or replace function public.console_unsubscribe(p_token text) returns boolean
language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false;end if;
 update private.console_contact_preferences set email_consent='unsubscribed',unsubscribed_at=now(),source='email_unsubscribe',updated_at=now()
 where unsubscribe_token=p_token and email_consent<>'unsubscribed';
 get diagnostics changed=row_count;
 return changed>0;
end $$;
revoke all on function public.console_unsubscribe(text) from public,authenticated;
grant execute on function public.console_unsubscribe(text) to service_role;

CREATE OR REPLACE FUNCTION private.console_audience(a text, v text)
 RETURNS TABLE(id uuid, company_id uuid, first_name text, company_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p.id,p.company_id,coalesce(nullif(split_part(btrim(p.full_name),' ',1),''),'there'),c.name from public.profiles p join public.companies c on c.id=p.company_id join auth.users u on u.id=p.id
 where p.active and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<now()) and
 (a='everyone' or (a='admins' and p.role='hr_admin') or (a='company' and p.company_id::text=v) or (a='person' and p.id::text=v) or (a='selected' and p.id::text = any(string_to_array(v,','))) or (a='plan' and exists(select 1 from public.console_billing_subscriptions s where s.company_id=p.company_id and s.plan_name=v and s.status in ('active','trialing'))));
$function$
;
CREATE OR REPLACE FUNCTION private.console_dispatch(p_action text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare gate jsonb;u uuid:=auth.uid();s public.staff_members;b public.console_broadcasts;t public.console_support_tickets;target uuid;result jsonb;cnt integer;rev integer;
begin
 gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select * into s from public.staff_members where user_id=u and active;
 if p_action not in ('list','save','preview','test','send','cancel','readiness','people') or s.role not in ('owner','growth','customer_success','support') then
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,'message_denied','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_action='readiness' then return jsonb_build_object('ok',true,'data',jsonb_build_object('enabled',exists(select 1 from cron.job where jobname='vimbre-console-broadcasts' and active)));end if;
 if p_action='people' then
  if s.role<>'owner' then return jsonb_build_object('ok',false,'code','access_denied');end if;
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into result from (
   select p.id, coalesce(nullif(btrim(p.full_name),''),'Recipient') full_name,
     p.email,c.name company,coalesce(cp.email_consent,'not_subscribed') email_consent,
     coalesce(cp.cookie_analytics,'unknown') analytics_cookies,coalesce(cp.cookie_ads,'unknown') advertising_cookies
   from public.profiles p join public.companies c on c.id=p.company_id
   join auth.users a on a.id=p.id left join private.console_contact_preferences cp on cp.user_id=p.id
   where p.active and a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until<now())
   and (coalesce(p_payload->>'query','')='' or p.full_name ilike '%'||left(p_payload->>'query',80)||'%' or p.email ilike '%'||left(p_payload->>'query',80)||'%' or c.name ilike '%'||left(p_payload->>'query',80)||'%')
   order by p.full_name,p.id limit 40
  ) q;
  return jsonb_build_object('ok',true,'data',result);
 end if;
 if p_action='send' and not exists(select 1 from cron.job where jobname='vimbre-console-broadcasts' and active) then return jsonb_build_object('ok',false,'code','delivery_paused');end if;
 if p_action='list' then
 select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc),'[]') into result from(select b.*,(select count(*) from private.console_broadcast_recipients r where r.broadcast_id=b.id and r.delivered_at is not null) delivered,(select count(*) from private.console_user_notifications n where n.kind='broadcast' and n.source_id=b.id and n.read_at is not null) opened from public.console_broadcasts b where s.role='owner' or b.created_by=u order by created_at desc limit 100)x;
 return jsonb_build_object('ok',true,'data',result);end if;
 begin target:=(p_payload->>'id')::uuid;exception when others then return jsonb_build_object('ok',false,'code','invalid_input');end;
 if target is null then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 perform pg_advisory_xact_lock(hashtextextended(target::text,0));
 if p_action='save' then
  if length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 120 or length(btrim(coalesce(p_payload->>'body',''))) not between 1 and 5000 or coalesce(p_payload->>'message_type','') not in ('announcement','product_update','maintenance','billing','personal_note') or coalesce(p_payload->>'audience','') not in ('everyone','admins','company','person','plan','selected') or coalesce(p_payload->>'link','') !~ '^/app/[^[:cntrl:]\\]*$' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  if p_payload->>'audience'='selected' and (s.role<>'owner' or coalesce(p_payload->>'audience_value','') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(,[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}){0,99} or s.role='support' and p_payload->>'audience'<>'person' then return jsonb_build_object('ok',false,'code','access_denied');end if;
  if s.role='support' then begin select * into t from public.console_support_tickets where id=(p_payload->>'ticket_id')::uuid and customer_user_id::text=p_payload->>'audience_value';exception when others then null;end;if t.id is null then return jsonb_build_object('ok',false,'code','access_denied');end if;end if;
  select * into b from public.console_broadcasts where id=target for update;
  if found and (b.status<>'draft' or (s.role<>'owner' and b.created_by<>u)) then return jsonb_build_object('ok',false,'code','conflict');end if;
  insert into public.console_broadcasts(id,title,body,message_type,audience,audience_value,ticket_id,link,expires_at,created_by,email_enabled)values(target,btrim(p_payload->>'title'),btrim(p_payload->>'body'),p_payload->>'message_type',p_payload->>'audience',coalesce(p_payload->>'audience_value',''),t.id,p_payload->>'link',nullif(p_payload->>'expires_at','')::timestamptz,u,case when s.role='owner' then coalesce((p_payload->>'email_enabled')::boolean,false) else false end)
  on conflict(id)do update set title=excluded.title,body=excluded.body,message_type=excluded.message_type,audience=excluded.audience,audience_value=excluded.audience_value,ticket_id=excluded.ticket_id,link=excluded.link,expires_at=excluded.expires_at,email_enabled=excluded.email_enabled,revision=console_broadcasts.revision+1,updated_at=now() returning * into b;
 else
  select * into b from public.console_broadcasts where id=target for update;
  if not found or (s.role<>'owner' and b.created_by<>u) then return jsonb_build_object('ok',false,'code','access_denied');end if;
  if p_action='test' then
   if s.role='growth' then return jsonb_build_object('ok',false,'code','access_denied');end if;
   insert into private.console_user_notifications(recipient_id,title,body,link,kind,source_id,expires_at)values(u,'Test: '||replace(b.title,'{first_name}',split_part(s.full_name,' ',1)),replace(replace(b.body,'{first_name}',split_part(s.full_name,' ',1)),'{company_name}','Vimbre'),b.link,'broadcast',gen_random_uuid(),now()+interval '1 day');
   -- Staff test is visible in the Console, not a customer workspace requirement.
   result:=jsonb_build_object('title',replace(b.title,'{first_name}',split_part(s.full_name,' ',1)),'body',replace(replace(b.body,'{first_name}',split_part(s.full_name,' ',1)),'{company_name}','Vimbre'));
  elsif p_action='cancel' then
   if b.status<>'scheduled' or exists(select 1 from private.console_broadcast_recipients where broadcast_id=b.id and delivered_at is not null) then return jsonb_build_object('ok',false,'code','conflict');end if;
   update public.console_broadcasts set status='draft',scheduled_at=null,revision=revision+1 where id=b.id;delete from private.console_broadcast_recipients where broadcast_id=b.id;
  else
   select count(*) into cnt from private.console_audience(b.audience,b.audience_value);
   if p_action='preview' then return jsonb_build_object('ok',true,'data',jsonb_build_object('count',cnt,'revision',b.revision,'email_count',(select count(*) from private.console_audience(b.audience,b.audience_value) x join private.console_contact_preferences pref on pref.user_id=x.id and pref.email_consent='subscribed')));end if;
   if s.role='growth' or (s.role='customer_success' and b.audience<>'company') or (s.role='support' and (b.audience<>'person' or not exists(select 1 from public.console_support_tickets where id=b.ticket_id and customer_user_id::text=b.audience_value))) then return jsonb_build_object('ok',false,'code','access_denied');end if;
   if b.status<>'draft' then return jsonb_build_object('ok',true,'data',jsonb_build_object('status',b.status));end if;
   if cnt=0 or cnt is distinct from (p_payload->>'count')::integer or b.revision is distinct from (p_payload->>'revision')::integer or (b.expires_at is not null and b.expires_at<=greatest(now(),nullif(p_payload->>'scheduled_at','')::timestamptz)) then return jsonb_build_object('ok',false,'code','conflict');end if;
   insert into private.console_broadcast_recipients select b.id,id,company_id,first_name,company_name,null from private.console_audience(b.audience,b.audience_value) on conflict do nothing;
   update public.console_broadcasts set status='scheduled',scheduled_at=coalesce(nullif(p_payload->>'scheduled_at','')::timestamptz,now()),expected_count=cnt,send_started_at=now(),confirmed_by=u where id=b.id;
   perform private.console_deliver_broadcasts();
  end if;
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(u,'message_'||p_action,'allowed','broadcast',target);
 return jsonb_build_object('ok',true,'data',coalesce(result,to_jsonb(b)));
exception when invalid_text_representation or datetime_field_overflow then return jsonb_build_object('ok',false,'code','invalid_input');
end $function$
) then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  if s.role='customer_success' and p_payload->>'audience'<>'company' or s.role='support' and p_payload->>'audience'<>'person' then return jsonb_build_object('ok',false,'code','access_denied');end if;
  if s.role='support' then begin select * into t from public.console_support_tickets where id=(p_payload->>'ticket_id')::uuid and customer_user_id::text=p_payload->>'audience_value';exception when others then null;end;if t.id is null then return jsonb_build_object('ok',false,'code','access_denied');end if;end if;
  select * into b from public.console_broadcasts where id=target for update;
  if found and (b.status<>'draft' or (s.role<>'owner' and b.created_by<>u)) then return jsonb_build_object('ok',false,'code','conflict');end if;
  insert into public.console_broadcasts(id,title,body,message_type,audience,audience_value,ticket_id,link,expires_at,created_by)values(target,btrim(p_payload->>'title'),btrim(p_payload->>'body'),p_payload->>'message_type',p_payload->>'audience',coalesce(p_payload->>'audience_value',''),t.id,p_payload->>'link',nullif(p_payload->>'expires_at','')::timestamptz,u)
  on conflict(id)do update set title=excluded.title,body=excluded.body,message_type=excluded.message_type,audience=excluded.audience,audience_value=excluded.audience_value,ticket_id=excluded.ticket_id,link=excluded.link,expires_at=excluded.expires_at,revision=console_broadcasts.revision+1,updated_at=now() returning * into b;
 else
  select * into b from public.console_broadcasts where id=target for update;
  if not found or (s.role<>'owner' and b.created_by<>u) then return jsonb_build_object('ok',false,'code','access_denied');end if;
  if p_action='test' then
   if s.role='growth' then return jsonb_build_object('ok',false,'code','access_denied');end if;
   insert into private.console_user_notifications(recipient_id,title,body,link,kind,source_id,expires_at)values(u,'Test: '||replace(b.title,'{first_name}',split_part(s.full_name,' ',1)),replace(replace(b.body,'{first_name}',split_part(s.full_name,' ',1)),'{company_name}','Vimbre'),b.link,'broadcast',gen_random_uuid(),now()+interval '1 day');
   -- Staff test is visible in the Console, not a customer workspace requirement.
   result:=jsonb_build_object('title',replace(b.title,'{first_name}',split_part(s.full_name,' ',1)),'body',replace(replace(b.body,'{first_name}',split_part(s.full_name,' ',1)),'{company_name}','Vimbre'));
  elsif p_action='cancel' then
   if b.status<>'scheduled' or exists(select 1 from private.console_broadcast_recipients where broadcast_id=b.id and delivered_at is not null) then return jsonb_build_object('ok',false,'code','conflict');end if;
   update public.console_broadcasts set status='draft',scheduled_at=null,revision=revision+1 where id=b.id;delete from private.console_broadcast_recipients where broadcast_id=b.id;
  else
   select count(*) into cnt from private.console_audience(b.audience,b.audience_value);
   if p_action='preview' then return jsonb_build_object('ok',true,'data',jsonb_build_object('count',cnt,'revision',b.revision));end if;
   if s.role='growth' or (s.role='customer_success' and b.audience<>'company') or (s.role='support' and (b.audience<>'person' or not exists(select 1 from public.console_support_tickets where id=b.ticket_id and customer_user_id::text=b.audience_value))) then return jsonb_build_object('ok',false,'code','access_denied');end if;
   if b.status<>'draft' then return jsonb_build_object('ok',true,'data',jsonb_build_object('status',b.status));end if;
   if cnt=0 or cnt is distinct from (p_payload->>'count')::integer or b.revision is distinct from (p_payload->>'revision')::integer or (b.expires_at is not null and b.expires_at<=greatest(now(),nullif(p_payload->>'scheduled_at','')::timestamptz)) then return jsonb_build_object('ok',false,'code','conflict');end if;
   insert into private.console_broadcast_recipients select b.id,id,company_id,first_name,company_name,null from private.console_audience(b.audience,b.audience_value) on conflict do nothing;
   update public.console_broadcasts set status='scheduled',scheduled_at=coalesce(nullif(p_payload->>'scheduled_at','')::timestamptz,now()),expected_count=cnt,send_started_at=now(),confirmed_by=u where id=b.id;
   perform private.console_deliver_broadcasts();
  end if;
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(u,'message_'||p_action,'allowed','broadcast',target);
 return jsonb_build_object('ok',true,'data',coalesce(result,to_jsonb(b)));
exception when invalid_text_representation or datetime_field_overflow then return jsonb_build_object('ok',false,'code','invalid_input');
end $function$
;
