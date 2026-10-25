create function private.console_dispatch(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare gate jsonb;u uuid:=auth.uid();s public.staff_members;b public.console_broadcasts;t public.console_support_tickets;target uuid;result jsonb;cnt integer;rev integer;
begin
 gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select * into s from public.staff_members where user_id=u and active;
 if p_action not in ('list','save','preview','test','send','cancel') or s.role not in ('owner','growth','customer_success','support') then
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,'message_denied','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_action='list' then
 select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc),'[]') into result from(select b.*,(select count(*) from private.console_broadcast_recipients r where r.broadcast_id=b.id and r.delivered_at is not null) delivered,(select count(*) from private.console_user_notifications n where n.kind='broadcast' and n.source_id=b.id and n.read_at is not null) opened from public.console_broadcasts b where s.role='owner' or b.created_by=u order by created_at desc limit 100)x;
 return jsonb_build_object('ok',true,'data',result);end if;
 begin target:=(p_payload->>'id')::uuid;exception when others then return jsonb_build_object('ok',false,'code','invalid_input');end;
 if target is null then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 perform pg_advisory_xact_lock(hashtextextended(target::text,0));
 if p_action='save' then
  if length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 120 or length(btrim(coalesce(p_payload->>'body',''))) not between 1 and 5000 or coalesce(p_payload->>'message_type','') not in ('announcement','product_update','maintenance','billing','personal_note') or coalesce(p_payload->>'audience','') not in ('everyone','admins','company','person','plan') or coalesce(p_payload->>'link','') !~ '^/app/[^[:cntrl:]\\]*$' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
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
   update public.console_broadcasts set status='scheduled',scheduled_at=coalesce(nullif(p_payload->>'scheduled_at','')::timestamptz,now()),expected_count=cnt,send_started_at=now() where id=b.id;
   perform private.console_deliver_broadcasts();
  end if;
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(u,'message_'||p_action,'allowed','broadcast',target);
 return jsonb_build_object('ok',true,'data',coalesce(result,to_jsonb(b)));
exception when invalid_text_representation or datetime_field_overflow then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
revoke all on function private.console_dispatch(text,jsonb) from public,anon,service_role;
grant execute on function private.console_dispatch(text,jsonb) to authenticated;
create function public.console_dispatch(p_action text,p_payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select private.console_dispatch(p_action,p_payload)$$;
revoke all on function public.console_dispatch(text,jsonb) from public,anon,service_role;
grant execute on function public.console_dispatch(text,jsonb) to authenticated;
create function private.console_support_delivery(p_ticket uuid) returns jsonb language sql stable security definer set search_path='' as $$select coalesce(jsonb_agg(jsonb_build_object('message_id',message_id,'status',status)),'[]') from private.console_mail_queue where ticket_id=p_ticket$$;
revoke all on function private.console_support_delivery(uuid) from public,anon,authenticated,service_role;
grant execute on function private.console_support_delivery(uuid) to console_backend;
