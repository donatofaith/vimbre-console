CREATE OR REPLACE FUNCTION private.console_account_actions(p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare guard jsonb;staff public.staff_members;cid uuid;pid uuid;v_target uuid;result jsonb;body text;before_state boolean;inv public.invitations;
begin
 guard:=private.console_custom_gate(case when p_action in('person','reset_password','resend_invitation')then 'people'else 'companies'end);if not coalesce((guard->>'ok')::boolean,false)then return guard;end if;
 select * into staff from public.staff_members where user_id=auth.uid()and active;
 if p_action='person'then
  if not exists(select 1 from public.staff_permissions where role=staff.role and page='people')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  pid:=(p_payload->>'id')::uuid;select company_id into cid from public.profiles where id=pid;
 elsif p_action='reset_password'then
  if staff.role not in('owner','support')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  pid:=(p_payload->>'id')::uuid;select company_id into cid from public.profiles where id=pid and active;
 elsif p_action='resend_invitation'then
  if staff.role not in('owner','support')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  select * into inv from public.invitations where id=(p_payload->>'id')::uuid and status='pending'for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;cid:=inv.company_id;
 else
  if not exists(select 1 from public.staff_permissions where role=staff.role and page='companies')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  cid:=(p_payload->>'id')::uuid;
 end if;
 if cid is null or not exists(select 1 from public.companies where id=cid)then return jsonb_build_object('ok',false,'code','not_found');end if;
 if p_action='company'then
  select jsonb_build_object('id',c.id,'name',c.name,'contact_email',c.contact_email,'created_at',c.created_at,'people',(select count(*)from public.profiles where company_id=cid),'active_people',(select count(*)from public.profiles where company_id=cid and active),'suspended',exists(select 1 from private.console_company_access where company_id=cid),'last_sign_in_at',(select max(u.last_sign_in_at)from auth.users u join public.profiles p on p.id=u.id where p.company_id=cid),'notes',case when staff.role in('owner','customer_success')then coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'body',n.body,'author',s.full_name,'created_at',n.created_at)order by n.created_at desc)from private.console_company_notes n join public.staff_members s on s.user_id=n.staff_user_id where n.company_id=cid),'[]'::jsonb)else '[]'::jsonb end,'billing',case when staff.role='growth'then null when staff.role in('owner','finance')then(select jsonb_build_object('plan_name',b.plan_name,'status',b.status,'trial_end',b.trial_end,'renewal',b.current_period_end,'customer_id',b.customer_id,'amount_minor',b.amount_minor,'currency',b.currency)from public.console_billing_subscriptions b where company_id=cid order by updated_at desc limit 1)else(select jsonb_build_object('plan_name',b.plan_name,'status',b.status,'trial_end',b.trial_end,'renewal',b.current_period_end)from public.console_billing_subscriptions b where company_id=cid order by updated_at desc limit 1)end,'invitations',case when staff.role in('owner','support')then coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'full_name',i.full_name,'email',i.email,'expires_at',i.expires_at))from public.invitations i where i.company_id=cid and status='pending'),'[]'::jsonb)else '[]'::jsonb end,'events',coalesce((select jsonb_agg(to_jsonb(e))from(select l.action,l.created_at,s.full_name actor from public.staff_activity_log l left join public.staff_members s on s.user_id=l.staff_user_id where l.target_type='company'and l.target_id=cid order by l.id desc limit 50)e),'[]'::jsonb))into result from public.companies c where c.id=cid;
 elsif p_action='person'then
  select jsonb_build_object('id',p.id,'full_name',p.full_name,'email',p.email,'role',p.role,'active',p.active,'company',c.name,'company_id',c.id,'last_sign_in_at',u.last_sign_in_at,'created_at',p.created_at)into result from public.profiles p join public.companies c on c.id=p.company_id join auth.users u on u.id=p.id where p.id=pid;
 elsif p_action='add_note'then
  if staff.role not in('owner','customer_success')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  body:=btrim(coalesce(p_payload->>'body',''));if length(body)not between 1 and 5000 then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  insert into private.console_company_notes(company_id,staff_user_id,body)values(cid,staff.user_id,body);result:=jsonb_build_object('saved',true);
 elsif p_action='extend_trial'then
  if staff.role not in('owner','customer_success')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_extend_trial','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  select jsonb_build_object('subscription_id',id,'trial_end',trial_end)into result from public.console_billing_subscriptions where company_id=cid and status='trialing'and live order by updated_at desc limit 1;
  if result is null then return jsonb_build_object('ok',false,'code','trial_unavailable');end if;
 elsif p_action in('suspend','reopen')then
  if staff.role<>'owner'then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'account_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
  if not exists(select 1 from public.companies where id=cid and name=p_payload->>'confirm_name')then return jsonb_build_object('ok',false,'code','name_mismatch');end if;
  perform pg_advisory_xact_lock(hashtextextended(cid::text,0));
  before_state:=exists(select 1 from private.console_company_access where company_id=cid);
  if p_action='suspend'and not before_state then
   insert into private.console_company_access(company_id,suspended_by)values(cid,staff.user_id);
   insert into private.console_suspended_profiles(company_id,user_id)select cid,id from public.profiles where company_id=cid and active;
   update public.profiles set active=false where company_id=cid and active;
  elsif p_action='reopen'and before_state then
   delete from private.console_company_access where company_id=cid;
   update public.profiles set active=true where company_id=cid and id in(select user_id from private.console_suspended_profiles where company_id=cid);
   delete from private.console_suspended_profiles where company_id=cid;
  end if;result:=jsonb_build_object('saved',true);
 elsif p_action in('reset_password','resend_invitation')then
  if exists(select 1 from private.console_company_access where company_id=cid)then return jsonb_build_object('ok',false,'code','company_suspended');end if;
  v_target:=coalesce(pid,inv.id);perform pg_advisory_xact_lock(hashtextextended('console_mail_'||v_target::text,0));
  if exists(select 1 from private.console_account_mail where target=v_target and actor=staff.user_id and created_at>now()-interval '1 minute')then return jsonb_build_object('ok',false,'code','rate_limited');end if;
  if(select count(*)from private.console_account_mail where actor=staff.user_id and created_at>now()-interval '1 hour')>=30 then return jsonb_build_object('ok',false,'code','rate_limited');end if;
  insert into private.console_account_mail(actor,target,kind)values(staff.user_id,v_target,p_action);
  if p_action='reset_password'then select jsonb_build_object('email',email)into result from public.profiles where id=pid;
  else update public.invitations set expires_at=now()+interval '48 hours',last_requested_at=now()where id=inv.id;result:=jsonb_build_object('email',inv.email,'full_name',inv.full_name,'invitation_id',inv.id,'invited_user_id',inv.invited_user_id);end if;
 else return jsonb_build_object('ok',false,'code','invalid_input');end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(staff.user_id,'account_'||p_action,'allowed',case when pid is null then 'company'else 'person'end,coalesce(pid,cid));
 if not private.console_custom_allows(auth.uid(),'billing')then result:=result-'billing';end if;
 return jsonb_build_object('ok',true,'data',result);
exception when invalid_text_representation then return jsonb_build_object('ok',false,'code','invalid_input');end $function$;

CREATE OR REPLACE FUNCTION private.console_dispatch(p_action text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare gate jsonb;u uuid:=auth.uid();s public.staff_members;b public.console_broadcasts;t public.console_support_tickets;target uuid;result jsonb;cnt integer;rev integer;
begin
 gate:=private.console_custom_gate('messages');if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
 select * into s from public.staff_members where user_id=u and active;
 if p_action not in ('list','save','preview','test','send','cancel','readiness') or s.role not in ('owner','growth','customer_success','support') then
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,'message_denied','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_action='readiness' then return jsonb_build_object('ok',true,'data',jsonb_build_object('enabled',exists(select 1 from cron.job where jobname='vimbre-console-broadcasts' and active)));end if;
 if p_action='send' and not exists(select 1 from cron.job where jobname='vimbre-console-broadcasts' and active) then return jsonb_build_object('ok',false,'code','delivery_paused');end if;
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
   update public.console_broadcasts set status='scheduled',scheduled_at=coalesce(nullif(p_payload->>'scheduled_at','')::timestamptz,now()),expected_count=cnt,send_started_at=now(),confirmed_by=u where id=b.id;
   perform private.console_deliver_broadcasts();
  end if;
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(u,'message_'||p_action,'allowed','broadcast',target);
 return jsonb_build_object('ok',true,'data',coalesce(result,to_jsonb(b)));
exception when invalid_text_representation or datetime_field_overflow then return jsonb_build_object('ok',false,'code','invalid_input');
end $function$;

CREATE OR REPLACE FUNCTION private.console_reports(p_page text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'UTC'
AS $function$
declare guard jsonb;s public.staff_members;cfg private.console_reporting_settings;result jsonb;d date:=(now()at time zone 'UTC')::date;input private.console_finance_inputs;fc private.console_forecasts;expected integer;
begin
 guard:=private.console_custom_gate(case when p_page in('reporting_settings','save_settings','digest_preference','finance_input','save_finance')then 'settings'when p_page='save_forecast'then 'forecast'when p_page='attention'then 'today'else p_page end);if not coalesce((guard->>'ok')::boolean,false)then return guard;end if;select * into s from public.staff_members where user_id=auth.uid()and active;
 if p_page is null or p_page not in('health','ai_costs','money','forecast','attention','reporting_settings','save_settings','save_finance','save_forecast','digest_preference','finance_input')or(p_page in('health','ai_costs','money')and not exists(select 1 from public.staff_permissions where role=s.role and page=p_page))or(p_page in('forecast','save_forecast','save_finance','finance_input')and s.role not in('owner','finance'))or(p_page in('reporting_settings','save_settings','digest_preference')and s.role<>'owner')then
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(s.user_id,'report_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 perform private.console_collect_day();select * into cfg from private.console_reporting_settings;
 if p_page='health'then
  select jsonb_build_object('snapshot',(select taken_at from private.console_daily_runs where day=d),'health_confirmed',cfg.health_confirmed,'onboarding_confirmed',cfg.onboarding_confirmed,'rows',coalesce((select jsonb_agg(jsonb_build_object('company_id',x.company_id,'company_name',x.company_name,'seats',x.seats,'active_people',x.active_people,'decisions',x.decisions,'context_added',x.context_added,'roles_filled',x.roles_filled,'on_time',x.on_time,'due_tasks',x.due_tasks,'role_views',x.role_views,'capture_kept',x.capture_kept,'capture_reviewed',x.capture_reviewed,'onboarding_steps',x.onboarding_steps,'health',case when not cfg.health_confirmed then null when coalesce(x.last_sign_in,x.joined_at)<=now()-make_interval(days=>cfg.quiet_days)then 'Quiet'when x.active_people>=cfg.healthy_people and x.last_progress>=now()-make_interval(days=>cfg.progress_days)then 'Healthy'else 'Slipping'end)order by x.company_name)from(select c.*from private.console_company_daily c where c.day=d and c.company_name ilike '%'||left(coalesce(p_payload->>'search',''),80)||'%'order by c.company_name,c.company_id limit 51 offset least(10000,greatest(0,coalesce((p_payload->>'page')::integer,0)))*50)x),'[]'::jsonb),'cohorts',coalesce((select jsonb_agg(to_jsonb(t))from(select to_char(c.joined_at at time zone 'UTC','YYYY-MM')cohort,count(*)filter(where d>=(c.joined_at at time zone 'UTC')::date+28)eligible_4,count(w4.day)observed_4,count(*)filter(where w4.active_people>0)active_4,count(*)filter(where d>=(c.joined_at at time zone 'UTC')::date+56)eligible_8,count(w8.day)observed_8,count(*)filter(where w8.active_people>0)active_8,count(*)filter(where d>=(c.joined_at at time zone 'UTC')::date+84)eligible_12,count(w12.day)observed_12,count(*)filter(where w12.active_people>0)active_12 from private.console_company_daily c left join private.console_company_daily w4 on w4.company_id=c.company_id and w4.day=(c.joined_at at time zone 'UTC')::date+28 left join private.console_company_daily w8 on w8.company_id=c.company_id and w8.day=(c.joined_at at time zone 'UTC')::date+56 left join private.console_company_daily w12 on w12.company_id=c.company_id and w12.day=(c.joined_at at time zone 'UTC')::date+84 where c.day=d group by 1 order by 1 desc limit 12)t),'[]'::jsonb))into result;
 elsif p_page='ai_costs'then
  select jsonb_build_object('snapshot',(select taken_at from private.console_daily_runs where day=d),'currency','USD','companies',coalesce((select jsonb_agg(jsonb_build_object('company_name',c.company_name,'task',a.task,'calls',a.calls,'failed',a.failed,'pending',a.pending,'fallback_calls',a.fallback_calls,'input_tokens',a.input_tokens,'output_tokens',a.output_tokens,'cost_usd',a.cost_usd,'estimated',a.estimated,'billing_share_percent',case when c.gbp_mrr>0 and i.usd_to_gbp is not null then 10000*a.cost_usd*i.usd_to_gbp/c.gbp_mrr end))from private.console_ai_daily a join private.console_company_daily c using(day,company_id)left join private.console_finance_inputs i on i.month=date_trunc('month',d)::date where a.day=d),'[]'::jsonb),'models',coalesce((select jsonb_agg(jsonb_build_object('model_name',model_name,'calls',calls,'input_tokens',input_tokens,'output_tokens',output_tokens,'cost_usd',cost_usd,'estimated',estimated))from private.console_ai_models_daily where day=d),'[]'::jsonb))into result;
 elsif p_page='money'then result:=private.console_money(d)||jsonb_build_object('history',coalesce((select jsonb_agg(to_jsonb(h)order by h.day)from(select r.day,case when r.billing_ready then coalesce(sum(c.gbp_mrr),0)end mrr from private.console_daily_runs r left join private.console_company_daily c on c.day=r.day group by r.day,r.billing_ready order by r.day desc limit 366)h),'[]'::jsonb));
 elsif p_page='forecast'then result:=jsonb_build_object('baseline',private.console_money(d),'scenarios',coalesce((select jsonb_agg(jsonb_build_object('scenario',scenario,'new_companies',new_companies,'churn_percent',churn_percent,'average_minor',average_minor,'upgrade_percent',upgrade_percent,'upgrade_minor',upgrade_minor,'version',version))from private.console_forecasts),'[]'::jsonb));
 elsif p_page='attention'then result:=jsonb_build_object('items',private.console_custom_attention(),'first_reply_configured',cfg.first_reply_hours is not null);
 elsif p_page='reporting_settings'then result:=to_jsonb(cfg)-'singleton'||jsonb_build_object('last_digest',(select jsonb_build_object('day',london_day,'status',status)from private.console_digest_queue where user_id=s.user_id order by created_at desc limit 1),'digest_available',exists(select 1 from cron.job where jobname='vimbre-console-reporting'and active),'digest_enabled',coalesce((select enabled from private.console_digest_preferences where user_id=s.user_id),false));
 elsif p_page='save_settings'then
  update private.console_reporting_settings set health_confirmed=(p_payload->>'health_confirmed')::boolean,onboarding_confirmed=(p_payload->>'onboarding_confirmed')::boolean,quiet_days=(p_payload->>'quiet_days')::integer,progress_days=(p_payload->>'progress_days')::integer,healthy_people=(p_payload->>'healthy_people')::integer,seat_percent=(p_payload->>'seat_percent')::integer,trial_days=(p_payload->>'trial_days')::integer,first_reply_hours=nullif(p_payload->>'first_reply_hours','')::integer,ai_jump=(p_payload->>'ai_jump')::numeric,error_percent=(p_payload->>'error_percent')::integer,error_min_calls=(p_payload->>'error_min_calls')::integer,version=version+1 where singleton and version=(p_payload->>'version')::integer returning to_jsonb(console_reporting_settings)-'singleton'into result;
  if result is null then return jsonb_build_object('ok',false,'code','conflict');end if;
 elsif p_page='digest_preference'then
  if(p_payload->>'enabled')::boolean and not exists(select 1 from cron.job where jobname='vimbre-console-reporting'and active)then return jsonb_build_object('ok',false,'code','delivery_paused');end if;
  insert into private.console_digest_preferences(user_id,enabled)values(s.user_id,(p_payload->>'enabled')::boolean)on conflict(user_id)do update set enabled=excluded.enabled,updated_at=now();result:=jsonb_build_object('saved',true);
 elsif p_page='finance_input'then
  select to_jsonb(f)-'updated_by'into result from private.console_finance_inputs f where month=(p_payload->>'month')::date;
  result:=coalesce(result,jsonb_build_object('month',p_payload->>'month','version',0));
 elsif p_page='save_finance'then
  expected:=coalesce((p_payload->>'version')::integer,0);
  insert into private.console_finance_inputs(month,cash_minor,spend_minor,direct_cost_minor,marketing_minor,usd_to_gbp,fx_date,updated_by)values((p_payload->>'month')::date,nullif(p_payload->>'cash_minor','')::bigint,nullif(p_payload->>'spend_minor','')::bigint,nullif(p_payload->>'direct_cost_minor','')::bigint,nullif(p_payload->>'marketing_minor','')::bigint,nullif(p_payload->>'usd_to_gbp','')::numeric,nullif(p_payload->>'fx_date','')::date,s.user_id)on conflict(month)do update set cash_minor=excluded.cash_minor,spend_minor=excluded.spend_minor,direct_cost_minor=excluded.direct_cost_minor,marketing_minor=excluded.marketing_minor,usd_to_gbp=excluded.usd_to_gbp,fx_date=excluded.fx_date,updated_by=s.user_id,updated_at=now(),version=console_finance_inputs.version+1 where console_finance_inputs.version=expected returning to_jsonb(console_finance_inputs)-'updated_by'into result;
  if result is null then return jsonb_build_object('ok',false,'code','conflict');end if;
 elsif p_page='save_forecast'then
  expected:=coalesce((p_payload->>'version')::integer,0);
  insert into private.console_forecasts(scenario,new_companies,churn_percent,average_minor,upgrade_percent,upgrade_minor,updated_by)values(p_payload->>'scenario',(p_payload->>'new_companies')::numeric,(p_payload->>'churn_percent')::numeric,(p_payload->>'average_minor')::numeric,(p_payload->>'upgrade_percent')::numeric,(p_payload->>'upgrade_minor')::numeric,s.user_id)on conflict(scenario)do update set new_companies=excluded.new_companies,churn_percent=excluded.churn_percent,average_minor=excluded.average_minor,upgrade_percent=excluded.upgrade_percent,upgrade_minor=excluded.upgrade_minor,version=console_forecasts.version+1,updated_by=s.user_id,updated_at=now()where console_forecasts.version=expected returning to_jsonb(console_forecasts)-'updated_by'into result;
  if result is null then return jsonb_build_object('ok',false,'code','conflict');end if;
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,changes)values(s.user_id,'report_'||p_page,'allowed',case when p_page like 'save_%'or p_page='digest_preference'then jsonb_build_object('new',result)else '{}'::jsonb end);
 return jsonb_build_object('ok',true,'data',result);
exception when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return jsonb_build_object('ok',false,'code','invalid_input');end $function$;

CREATE OR REPLACE FUNCTION private.console_request(p_page text, p_search text, p_page_number integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.staff_members;s public.staff_console_sessions;sid uuid;access_mode text;payload jsonb;identity jsonb:=private.console_identity();uid uuid;permitted jsonb;safe_action text;calls integer;created integer;
begin
 uid:=(identity->>'user_id')::uuid;sid:=(identity->>'session_id')::uuid;
 safe_action:=case when p_page in ('self','touch','today','companies','people','billing','money','investor','support','messages','health','ai_costs','ai_settings','team','activity','settings','system') then p_page else 'unknown' end;
 if uid is null or not(identity->>'confirmed')::boolean then return jsonb_build_object('ok',false,'code','sign_in');end if;
 insert into public.staff_request_windows(user_id) values(uid) on conflict(user_id) do update set requests=case when staff_request_windows.window_start<now()-interval '1 minute' then 1 else staff_request_windows.requests+1 end,window_start=case when staff_request_windows.window_start<now()-interval '1 minute' then now() else staff_request_windows.window_start end returning requests into calls;
 if calls>120 then
  if calls=121 then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'rate_limited');end if;
  return jsonb_build_object('ok',false,'code','rate_limited');
 end if;
 select * into m from public.staff_members where user_id=uid and active;
 if not found then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if identity->>'aal' is distinct from 'aal2' then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'mfa_required');return jsonb_build_object('ok',false,'code','mfa_required');end if;
 if sid is null or not(identity->>'valid')::boolean then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'expired');return jsonb_build_object('ok',false,'code','session_expired');end if;
 insert into public.staff_console_sessions(session_id,user_id)select sid,uid where (identity->>'recent')::boolean on conflict do nothing;
 get diagnostics created = row_count;
 if created=1 then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,'sign_in','allowed');end if;
 select * into s from public.staff_console_sessions where session_id=sid and user_id=uid for update;
 if not found then return jsonb_build_object('ok',false,'code','session_expired');end if;
 if s.revoked or s.last_activity_at<=now()-interval '30 minutes' then update public.staff_console_sessions set revoked=true where session_id=sid;insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'expired');return jsonb_build_object('ok',false,'code','session_expired');end if;
 if safe_action<>'self' then update public.staff_console_sessions set last_activity_at=now() where session_id=sid;end if;
 if safe_action in ('self','touch')then select jsonb_object_agg(page,access)into permitted from public.staff_permissions where role=m.role and private.console_custom_allows(uid,page);return jsonb_build_object('ok',true,'data',jsonb_build_object('name',m.full_name,'role',m.role,'permissions',permitted));end if;
 select access into access_mode from public.staff_permissions where role=m.role and page=p_page and private.console_custom_allows(uid,p_page);
 if not found then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if length(coalesce(p_search,''))>80 or p_page_number not between 0 and 10000 or p_page_number is null then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 if p_page in ('today','companies','people')then payload:=private.console_accounts(p_page,coalesce(p_search,''),p_page_number*25);
 elsif p_page='activity' then select coalesce(jsonb_agg(to_jsonb(t)),'[]')into payload from(select l.id,actor.full_name staff,l.action,l.outcome,l.created_at from public.staff_activity_log l left join public.staff_members actor on actor.user_id=l.staff_user_id order by l.id desc limit 26 offset p_page_number*25)t;
 else return jsonb_build_object('ok',false,'code','not_available');end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'allowed');return jsonb_build_object('ok',true,'data',payload);
end $function$;

CREATE OR REPLACE FUNCTION private.console_stage_one(p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 ident jsonb:=private.console_identity(); uid uuid; staff public.staff_members; target uuid; ticket public.console_support_tickets; result jsonb; body_text text;
begin
 uid:=nullif(ident->>'user_id','')::uuid;
 if uid is null or not coalesce((ident->>'confirmed')::boolean,false) then return jsonb_build_object('ok',false,'code','sign_in'); end if;
 if ident->>'aal' is distinct from 'aal2' then return jsonb_build_object('ok',false,'code','mfa_required'); end if;
 if nullif(ident->>'session_id','') is null or not coalesce((ident->>'valid')::boolean,false) then return jsonb_build_object('ok',false,'code','session_expired'); end if;
 select * into staff from public.staff_members where user_id=uid and active;
 if not found then
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'stage_one','denied');
  return jsonb_build_object('ok',false,'code','access_denied');
 end if;
 if not exists(select 1 from public.staff_console_sessions where session_id=(ident->>'session_id')::uuid and user_id=uid and not revoked and last_activity_at>now()-interval '30 minutes') then return jsonb_build_object('ok',false,'code','session_expired'); end if;
 if not private.console_custom_allows(uid,case when p_action like 'billing_%'then 'billing'when p_action like 'messages_%'then 'messages'else 'support'end)then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,'custom_role_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if jsonb_typeof(p_payload) is distinct from 'object' then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
 if p_action='support_list' then
  if staff.role not in ('owner','support','customer_success','engineering') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into result from (select id,ticket_number,company_name,customer_name,customer_email,subject,category,priority,status,assigned_staff,created_at,updated_at,first_reply_at from public.console_support_tickets where (staff.role<>'engineering' or category='bug') order by case priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end,created_at limit 200) x;
 elsif p_action='support_detail' then
  if staff.role not in ('owner','support','customer_success','engineering') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin target:=(p_payload->>'ticket_id')::uuid; exception when others then target:=null; end;
  if target is null then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  select * into ticket from public.console_support_tickets where id=target and (staff.role<>'engineering' or category='bug');
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  select jsonb_build_object('ticket',to_jsonb(ticket),'messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.console_ticket_messages m where m.ticket_id=target),'[]'::jsonb),'notes',case when staff.role in ('owner','support') then coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at) from public.console_ticket_notes n where n.ticket_id=target),'[]'::jsonb) else '[]'::jsonb end) into result;
 elsif p_action='support_update' then
  if staff.role not in ('owner','support') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin target:=(p_payload->>'ticket_id')::uuid; exception when others then target:=null; end;
  if target is null then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if p_payload ? 'status' and p_payload->>'status' not in ('new','open','waiting_customer','resolved') then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if p_payload ? 'priority' and p_payload->>'priority' not in ('low','normal','high','urgent') then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  update public.console_support_tickets set status=coalesce(p_payload->>'status',status),priority=coalesce(p_payload->>'priority',priority),assigned_staff=case when p_payload ? 'assign_to_me' and (p_payload->>'assign_to_me')::boolean then uid else assigned_staff end,updated_at=now() where id=target returning * into ticket;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'support_update','allowed');
  result:=to_jsonb(ticket);
 elsif p_action='support_reply' then
  if staff.role not in ('owner','support') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin target:=(p_payload->>'ticket_id')::uuid; exception when others then target:=null; end;
  body_text:=btrim(coalesce(p_payload->>'body',''));
  if target is null or length(body_text) not between 1 and 10000 then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  select * into ticket from public.console_support_tickets where id=target for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  insert into public.console_ticket_messages(ticket_id,sender_kind,sender_staff,body) values(target,'staff',uid,body_text);
  update public.console_support_tickets set status='open',assigned_staff=coalesce(assigned_staff,uid),first_reply_at=coalesce(first_reply_at,now()),updated_at=now() where id=target returning * into ticket;
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'support_reply','allowed');
  result:=to_jsonb(ticket);
 elsif p_action='support_note' then
  if staff.role not in ('owner','support') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  begin target:=(p_payload->>'ticket_id')::uuid; exception when others then target:=null; end;
  body_text:=btrim(coalesce(p_payload->>'body',''));
  if target is null or length(body_text) not between 1 and 5000 then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if not exists(select 1 from public.console_support_tickets where id=target) then return jsonb_build_object('ok',false,'code','not_found'); end if;
  insert into public.console_ticket_notes(ticket_id,staff_user_id,body) values(target,uid,body_text);
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'support_note','allowed');
  result:=jsonb_build_object('saved',true);
 elsif p_action='messages_list' then
  if staff.role not in ('owner','growth','customer_success') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into result from (select id,title,body,message_type,audience,status,created_at,updated_at,scheduled_at,sent_at from public.console_broadcasts where (staff.role='owner' or status='draft') order by created_at desc limit 200) x;
 elsif p_action='messages_save' then
  if staff.role not in ('owner','growth','customer_success') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  body_text:=btrim(coalesce(p_payload->>'body',''));
  if length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 120 or length(body_text) not between 1 and 5000 then return jsonb_build_object('ok',false,'code','invalid_input'); end if;
  if staff.role<>'owner' and coalesce(p_payload->>'status','draft')<>'draft' then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  insert into public.console_broadcasts(title,body,message_type,audience,status,created_by) values(btrim(p_payload->>'title'),body_text,coalesce(p_payload->>'message_type','product_update'),coalesce(p_payload->>'audience','draft'),'draft',uid) returning to_jsonb(console_broadcasts.*) into result;
  insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,'message_draft_save','allowed');
 elsif p_action='billing_list' then
  if staff.role not in ('owner','finance','support','customer_success') then return jsonb_build_object('ok',false,'code','access_denied'); end if;
  if staff.role in ('support','customer_success') then
   select jsonb_build_object('subscriptions',coalesce((select jsonb_agg(to_jsonb(s) order by s.updated_at desc) from (select id,company_name,plan_name,status,current_period_end,trial_end from public.console_billing_subscriptions order by updated_at desc limit 500) s),'[]'::jsonb),'invoices','[]'::jsonb) into result;
  else
   select jsonb_build_object('subscriptions',coalesce((select jsonb_agg(to_jsonb(s) order by s.updated_at desc) from (select id,company_name,plan_name,amount_minor,currency,billing_interval,status,current_period_end,trial_end,cancel_at_period_end,failed_payment_count,cancellation_reason,updated_at from public.console_billing_subscriptions order by updated_at desc limit 500) s),'[]'::jsonb),'invoices',coalesce((select jsonb_agg(to_jsonb(i) order by i.stripe_updated_at desc nulls last) from (select id,subscription_id,company_name,amount_due_minor,amount_paid_minor,currency,status,due_at,paid_at,hosted_invoice_url from public.console_billing_invoices order by stripe_updated_at desc nulls last limit 500) i),'[]'::jsonb)) into result;
  end if;
 else return jsonb_build_object('ok',false,'code','not_available');
 end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome) values(uid,left(p_action,80),'allowed');
 return jsonb_build_object('ok',true,'data',result);
end $function$;

CREATE OR REPLACE FUNCTION private.console_support_actions(p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare gate jsonb;u uuid:=(private.console_identity()->>'user_id')::uuid;s public.staff_members;t public.console_support_tickets;r jsonb;target uuid;request uuid;mid uuid;tag text;old jsonb;
begin
 gate:=private.console_custom_gate(case when p_action like 'billing_%'then 'billing'else 'support'end);if not coalesce((gate->>'ok')::boolean,false) then return gate;end if;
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
end $function$;

CREATE OR REPLACE FUNCTION private.console_today()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'UTC'
AS $function$
declare gate jsonb;s public.staff_members;out jsonb;d date:=(now()at time zone 'UTC')::date;finance jsonb;week_start timestamptz:=date_trunc('week',now()at time zone 'UTC')at time zone 'UTC';
begin
 gate:=private.console_custom_gate('today');if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;select * into s from public.staff_members where user_id=auth.uid()and active;
 perform private.console_collect_day();
 out:=jsonb_build_object('new_companies',(select count(*)from public.companies where created_at>=week_start),'previous_week',(select count(*)from public.companies where created_at>=week_start-interval '1 week'and created_at<week_start));
 if s.role in('owner','customer_success','growth','engineering')then out:=out||jsonb_build_object('active_companies',(select count(*)from private.console_company_daily where day=d and active_people>0));end if;
 if s.role in('owner','finance')then finance:=private.console_money(d);out:=out||jsonb_build_object('paying_companies',finance->'paying_companies','monthly_billing',finance->'mrr','trials_ending',case when(finance->>'billing_ready')::boolean then(select count(*)from private.console_company_daily where day=d and trial_end between now()and now()+interval '7 days')end,'failed_payments',case when(finance->>'billing_ready')::boolean then(select count(*)from private.console_company_daily where day=d and payment_failed)end);end if;
 if s.role in('owner','support','customer_success','engineering')then out:=out||jsonb_build_object('tickets_waiting',(select count(*)from public.console_support_tickets where status in('new','open')and(s.role<>'engineering'or category='bug')),'oldest_ticket',(select min(created_at)from public.console_support_tickets where status in('new','open')and(s.role<>'engineering'or category='bug')));end if;
 if s.role in('owner','finance','engineering')then out:=out||jsonb_build_object('ai_cost_usd',(select coalesce(sum(cost_usd),0)from private.console_ai_daily where day=d));end if;
 if not private.console_custom_allows(s.user_id,'money')then out:=out-array['paying_companies','monthly_billing'];end if;if not private.console_custom_allows(s.user_id,'billing')then out:=out-array['trials_ending','failed_payments'];end if;if not private.console_custom_allows(s.user_id,'support')then out:=out-array['tickets_waiting','oldest_ticket'];end if;if not private.console_custom_allows(s.user_id,'health')then out:=out-'active_companies';end if;if not private.console_custom_allows(s.user_id,'ai_costs')then out:=out-'ai_cost_usd';end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(s.user_id,'today','allowed');return jsonb_build_object('ok',true,'data',out);
end $function$;

-- Existing runtime ownership stays narrow after replacing guard bodies.
grant create on schema private to console_backend;
alter function private.console_request(text,text,integer)owner to console_backend;
alter function private.console_stage_one(text,jsonb)owner to console_backend;
alter function private.console_support_actions(text,jsonb)owner to console_backend;
revoke create on schema private from console_backend;
