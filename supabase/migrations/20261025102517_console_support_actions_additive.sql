create function private.console_support_actions(p_action text,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare gate jsonb;u uuid:=(private.console_identity()->>'user_id')::uuid;s public.staff_members;t public.console_support_tickets;r jsonb;target uuid;request uuid;mid uuid;tag text;old jsonb;
begin
 gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select * into s from public.staff_members where user_id=u and active;
 if p_action in ('support_reply','support_tags','saved_replies','saved_reply_save','saved_reply_delete') then
  if (p_action='saved_replies' and s.role not in ('owner','support','customer_success','engineering')) or (p_action<>'saved_replies' and s.role not in ('owner','support')) then
   insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,left(p_action,80),'denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  if p_action='saved_replies' then select coalesce(jsonb_agg(to_jsonb(x) order by title),'[]') into r from public.console_saved_replies x;return jsonb_build_object('ok',true,'data',r);end if;
  if p_action='saved_reply_save' then
   if s.role<>'owner' or length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 120 or length(btrim(coalesce(p_payload->>'body',''))) not between 1 and 5000 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
   insert into public.console_saved_replies(id,title,body)values(coalesce(nullif(p_payload->>'id','')::uuid,gen_random_uuid()),btrim(p_payload->>'title'),btrim(p_payload->>'body'))on conflict(id)do update set title=excluded.title,body=excluded.body,updated_at=now() returning id into target;
  elsif p_action='saved_reply_delete' then
   if s.role<>'owner' then return jsonb_build_object('ok',false,'code','access_denied');end if;target:=(p_payload->>'id')::uuid;delete from public.console_saved_replies where id=target;
  else
   target:=(p_payload->>'ticket_id')::uuid;select * into t from public.console_support_tickets where id=target for update;
   if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
   if p_action='support_tags' then
    if jsonb_typeof(p_payload->'tags')<>'array' or jsonb_array_length(p_payload->'tags')>10 or exists(select 1 from jsonb_array_elements_text(p_payload->'tags')v where length(v) not between 1 and 30) then return jsonb_build_object('ok',false,'code','invalid_input');end if;
    update public.console_support_tickets set tags=array(select distinct btrim(v) from jsonb_array_elements_text(p_payload->'tags')v),updated_at=now() where id=target;
   else
    request:=coalesce(nullif(p_payload->>'request_id','')::uuid,gen_random_uuid());
    if request is null or length(btrim(coalesce(p_payload->>'body',''))) not between 1 and 10000 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
    select id into mid from public.console_ticket_messages where sender_staff=u and request_id=request;
    if mid is not null then return jsonb_build_object('ok',true,'data',jsonb_build_object('id',mid));end if;
    insert into public.console_ticket_messages(ticket_id,sender_kind,sender_staff,body,request_id)values(target,'staff',u,btrim(p_payload->>'body'),request)returning id into mid;
    update public.console_support_tickets set first_reply_at=coalesce(first_reply_at,now()),status='waiting_customer',assigned_staff=coalesce(assigned_staff,u),updated_at=now() where id=target;
    r:=jsonb_build_object('id',mid,'email','pending');
   end if;
  end if;
  insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(u,p_action,'allowed','support',target);
  return jsonb_build_object('ok',true,'data',coalesce(r,'{}'));
 end if;
 r:=private.console_stage_one(p_action,p_payload);
 if p_action='support_detail' and coalesce((r->>'ok')::boolean,false) and s.role in ('owner','support') then r:=jsonb_set(r,'{data,delivery}',private.console_support_delivery((p_payload->>'ticket_id')::uuid));end if;
 if not coalesce((r->>'ok')::boolean,false) and r->>'code'='access_denied' then insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,left(p_action,80),'denied');end if;
 return r;
exception when invalid_text_representation then return jsonb_build_object('ok',false,'code','invalid_input');
end $$;
grant create on schema private to console_backend;
alter function private.console_support_actions(text,jsonb) owner to console_backend;
revoke create on schema private from console_backend;
revoke all on function private.console_support_actions(text,jsonb) from public,anon,service_role;
grant execute on function private.console_support_actions(text,jsonb) to authenticated;
create function public.console_support_actions(p_action text,p_payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select private.console_support_actions(p_action,p_payload)$$;
revoke all on function public.console_support_actions(text,jsonb) from public,anon,service_role;
grant execute on function public.console_support_actions(text,jsonb) to authenticated;
