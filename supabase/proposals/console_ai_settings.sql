-- Shared application configuration only. No customer content, secrets or model calls.
create function private.console_ai_settings(p_action text default 'list',p_key text default '',p_revision text default '',p_values jsonb default '{}')returns jsonb
language plpgsql security definer set search_path=''as $$
declare gate jsonb;staff_role text;result jsonb;before_value jsonb;after_value jsonb;route public.ai_task_routes;limits public.ai_limits;primary_id uuid;fallback_id uuid;max_tokens integer;temp numeric;enabled_value boolean;daily_requests integer;monthly_requests integer;daily_cost numeric;monthly_cost numeric;
begin
 gate:=private.console_request('self','',0);
 if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;
 select role into staff_role from public.staff_members where user_id=auth.uid()and active;
 if staff_role is null or staff_role not in('owner','engineering')or not exists(select 1 from public.staff_permissions where role=staff_role and page='ai_settings'and access='full')then
  insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'ai_settings','denied');
  return jsonb_build_object('ok',false,'code','access_denied');
 end if;
 if p_action='list'then
  result:=jsonb_build_object('models',coalesce((select jsonb_agg(jsonb_build_object('id',id,'provider',provider,'model_name',model_name,'enabled',enabled,'input_price_per_million',input_price_per_million,'output_price_per_million',output_price_per_million)order by provider,model_name)from public.ai_models),'[]'::jsonb),'routes',coalesce((select jsonb_agg(jsonb_build_object('task',task,'primary_model_id',primary_model_id,'fallback_model_id',fallback_model_id,'max_output_tokens',max_output_tokens,'temperature',temperature,'enabled',enabled,'revision',md5(to_jsonb(r)::text))order by task)from public.ai_task_routes r),'[]'::jsonb),'limits',coalesce((select jsonb_agg(jsonb_build_object('plan',plan,'daily_request_limit',daily_request_limit,'monthly_request_limit',monthly_request_limit,'daily_cost_limit',daily_cost_limit,'monthly_cost_limit',monthly_cost_limit,'enabled',enabled,'revision',md5(to_jsonb(l)::text))order by case plan when 'free'then 0 when 'trial'then 1 when 'starter'then 2 when 'growth'then 3 when 'business'then 4 else 5 end)from public.ai_limits l),'[]'::jsonb),'history',coalesce((select jsonb_agg(to_jsonb(h))from(select s.full_name staff,l.action,l.created_at,l.changes from public.staff_activity_log l left join public.staff_members s on s.user_id=l.staff_user_id where l.action in('ai_route_saved','ai_limit_saved')and l.outcome='allowed'order by l.id desc limit 20)h),'[]'::jsonb));
  insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'ai_settings','allowed');
  return jsonb_build_object('ok',true,'data',result);
 end if;
 if p_action not in('save_route','save_limit')or p_action is null or p_key is null or length(p_key)not between 1 and 80 or p_revision is null or p_revision!~'^[a-f0-9]{32}$'or jsonb_typeof(p_values)is distinct from 'object'then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 if(select count(*)from public.staff_activity_log where staff_user_id=auth.uid()and action in('ai_route_saved','ai_limit_saved')and created_at>=now()-interval '1 hour')>=30 then return jsonb_build_object('ok',false,'code','rate_limited');end if;
 -- Serialize Console edits. Existing application reservations retain their own
 -- immutable model/rate snapshots and consume plan changes on new requests.
 perform pg_advisory_xact_lock(hashtextextended('console_ai_settings',0));
 if p_action='save_route'then
  select * into route from public.ai_task_routes where task=p_key for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  before_value:=jsonb_build_object('task',route.task,'primary_model_id',route.primary_model_id,'fallback_model_id',route.fallback_model_id,'max_output_tokens',route.max_output_tokens,'temperature',route.temperature,'enabled',route.enabled);
  if md5(to_jsonb(route)::text)<>p_revision then return jsonb_build_object('ok',false,'code','conflict');end if;
  if not(p_values?&array['primary_model_id','fallback_model_id','max_output_tokens','temperature','enabled'])or exists(select 1 from jsonb_object_keys(p_values)k where k not in('primary_model_id','fallback_model_id','max_output_tokens','temperature','enabled'))or jsonb_typeof(p_values->'primary_model_id')is distinct from 'string'or jsonb_typeof(p_values->'fallback_model_id')not in('string','null')or jsonb_typeof(p_values->'max_output_tokens')is distinct from 'number'or jsonb_typeof(p_values->'temperature')not in('number','null')or jsonb_typeof(p_values->'enabled')is distinct from 'boolean'then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  begin
   primary_id:=(p_values->>'primary_model_id')::uuid;fallback_id:=(p_values->>'fallback_model_id')::uuid;max_tokens:=(p_values->>'max_output_tokens')::integer;temp:=(p_values->>'temperature')::numeric;enabled_value:=(p_values->>'enabled')::boolean;
  exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok',false,'code','invalid_input');end;
  if max_tokens not between 1 and 8192 or (p_values->>'max_output_tokens')::numeric<>max_tokens or temp<0 or temp>1 or primary_id=fallback_id then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  -- Lock selected models consistently and require usable models for enabled routes.
  perform id from public.ai_models where id in(primary_id,fallback_id)order by id for share;
  if not exists(select 1 from public.ai_models where id=primary_id and(not enabled_value or enabled))or(fallback_id is not null and not exists(select 1 from public.ai_models where id=fallback_id and(not enabled_value or enabled)))then return jsonb_build_object('ok',false,'code','model_unavailable');end if;
  update public.ai_task_routes set primary_model_id=primary_id,fallback_model_id=fallback_id,max_output_tokens=max_tokens,temperature=temp,enabled=enabled_value where task=p_key returning jsonb_build_object('task',task,'primary_model_id',primary_model_id,'fallback_model_id',fallback_model_id,'max_output_tokens',max_output_tokens,'temperature',temperature,'enabled',enabled)into after_value;
 else
  select * into limits from public.ai_limits where plan=p_key for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found');end if;
  before_value:=jsonb_build_object('plan',limits.plan,'daily_request_limit',limits.daily_request_limit,'monthly_request_limit',limits.monthly_request_limit,'daily_cost_limit',limits.daily_cost_limit,'monthly_cost_limit',limits.monthly_cost_limit,'enabled',limits.enabled);
  if md5(to_jsonb(limits)::text)<>p_revision then return jsonb_build_object('ok',false,'code','conflict');end if;
  if not(p_values?&array['daily_request_limit','monthly_request_limit','daily_cost_limit','monthly_cost_limit','enabled'])or exists(select 1 from jsonb_object_keys(p_values)k where k not in('daily_request_limit','monthly_request_limit','daily_cost_limit','monthly_cost_limit','enabled'))or jsonb_typeof(p_values->'enabled')is distinct from 'boolean'then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  if p_key='enterprise'then
   if exists(select 1 from jsonb_each(p_values)e where e.key<>'enabled'and e.value<>'null'::jsonb)then return jsonb_build_object('ok',false,'code','company_limits_required');end if;
  elsif exists(select 1 from jsonb_each(p_values)e where e.key<>'enabled'and jsonb_typeof(e.value)<>'number')then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  begin
   daily_requests:=(p_values->>'daily_request_limit')::integer;monthly_requests:=(p_values->>'monthly_request_limit')::integer;daily_cost:=(p_values->>'daily_cost_limit')::numeric;monthly_cost:=(p_values->>'monthly_cost_limit')::numeric;enabled_value:=(p_values->>'enabled')::boolean;
  exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('ok',false,'code','invalid_input');end;
  if p_key<>'enterprise'and(daily_requests not between 0 and 1000000 or monthly_requests not between daily_requests and 31000000 or daily_cost not between 0 and 1000000 or monthly_cost not between daily_cost and 10000000 or (p_values->>'daily_request_limit')::numeric<>daily_requests or (p_values->>'monthly_request_limit')::numeric<>monthly_requests)then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  -- Preserve the client's approved trial request cap.
  if p_key='trial'and daily_requests<>15 then return jsonb_build_object('ok',false,'code','trial_limit_fixed');end if;
  update public.ai_limits set daily_request_limit=daily_requests,monthly_request_limit=monthly_requests,daily_cost_limit=daily_cost,monthly_cost_limit=monthly_cost,enabled=enabled_value where plan=p_key returning jsonb_build_object('plan',plan,'daily_request_limit',daily_request_limit,'monthly_request_limit',monthly_request_limit,'daily_cost_limit',daily_cost_limit,'monthly_cost_limit',monthly_cost_limit,'enabled',enabled)into after_value;
 end if;
 if before_value<>after_value then insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,changes)values(auth.uid(),case when p_action='save_route'then 'ai_route_saved'else 'ai_limit_saved'end,'allowed',case when p_action='save_route'then 'ai_route'else 'ai_plan'end,jsonb_build_object('key',p_key,'old',before_value,'new',after_value));end if;
 return jsonb_build_object('ok',true,'data',jsonb_build_object('saved',true));
end $$;
revoke all on function private.console_ai_settings(text,text,text,jsonb)from public,anon,service_role,console_backend;
grant execute on function private.console_ai_settings(text,text,text,jsonb)to authenticated;
create function public.console_ai_settings(p_action text default 'list',p_key text default '',p_revision text default '',p_values jsonb default '{}')returns jsonb language sql security invoker set search_path=''as $$select private.console_ai_settings(p_action,p_key,p_revision,p_values)$$;
revoke all on function public.console_ai_settings(text,text,text,jsonb)from public,anon,service_role;
grant execute on function public.console_ai_settings(text,text,text,jsonb)to authenticated;
