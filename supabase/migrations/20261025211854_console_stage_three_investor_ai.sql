create table private.console_investor_ai(id uuid primary key default gen_random_uuid(),staff_user_id uuid not null references public.staff_members(user_id),month date not null,source_hash text not null,source jsonb not null,model_name text not null,input_price numeric not null,output_price numeric not null,status text not null default 'pending'check(status in('pending','completed','failed')),metrics jsonb,input_tokens integer,output_tokens integer,cost_usd numeric,created_at timestamptz not null default now(),completed_at timestamptz,unique(staff_user_id,month,source_hash));
alter table private.console_investor_ai enable row level security;
revoke all on private.console_investor_ai from public,anon,authenticated,service_role,console_backend;
create function private.console_investor_ai_begin(p_month date)returns jsonb language plpgsql security definer set search_path=''set timezone='UTC'as $$
declare gate jsonb;source jsonb;fingerprint text;j private.console_investor_ai;m public.ai_models;u uuid:=auth.uid();
begin
 gate:=private.console_custom_gate('investor');if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;
 if not exists(select 1 from public.staff_members where user_id=u and active and role='owner')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,'investor_ai','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_month<>date_trunc('month',p_month)::date or p_month>date_trunc('month',current_date)::date then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 perform private.console_collect_day();source:=private.console_investor_numbers(p_month)#>'{rows,11}';fingerprint:=md5(source::text);
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));select *into j from private.console_investor_ai where staff_user_id=u and month=p_month and source_hash=fingerprint;
 if found then return jsonb_build_object('ok',j.status='completed','code',case when j.status='completed'then null when j.status='pending'then 'ai_pending'else 'ai_failed'end,'data',jsonb_build_object('cached',true,'metrics',j.metrics,'source',j.source));end if;
 if(select count(*)from private.console_investor_ai where staff_user_id=u and created_at>now()-interval '24 hours')>=5 then return jsonb_build_object('ok',false,'code','rate_limited');end if;
 select *into m from public.ai_models where enabled and provider='anthropic'order by input_price_per_million+output_price_per_million,id limit 1;
 if not found then return jsonb_build_object('ok',false,'code','ai_unavailable');end if;
 insert into private.console_investor_ai(staff_user_id,month,source_hash,source,model_name,input_price,output_price)values(u,p_month,fingerprint,source,m.model_name,m.input_price_per_million,m.output_price_per_million)returning *into j;
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(u,'investor_ai_requested','allowed');return jsonb_build_object('ok',true,'data',jsonb_build_object('id',j.id,'source',source,'model',j.model_name,'cached',false));
end $$;
revoke all on function private.console_investor_ai_begin(date)from public,anon,service_role,console_backend;grant execute on function private.console_investor_ai_begin(date)to authenticated;
create function public.console_investor_ai_begin(p_month date)returns jsonb language sql security invoker set search_path=''as $$select private.console_investor_ai_begin(p_month)$$;
revoke all on function public.console_investor_ai_begin(date)from public,anon,service_role;grant execute on function public.console_investor_ai_begin(date)to authenticated;
create function private.console_investor_ai_finish(p_id uuid,p_user uuid,p_metrics jsonb,p_input integer,p_output integer)returns boolean language plpgsql security definer set search_path=''as $$
declare finished boolean;
begin
 if auth.jwt()->>'role'is distinct from 'service_role'then raise insufficient_privilege;end if;
 if p_metrics is not null and(jsonb_typeof(p_metrics)<> 'array'or jsonb_array_length(p_metrics)not between 1 and 4 or exists(select 1 from jsonb_array_elements_text(p_metrics)x where x not in('mrr','growth_percent','new_companies','lost_companies','paying_companies','retention_percent','margin_percent','runway_months','started_companies')))then raise exception 'Invalid metric selection';end if;
 if p_input is not null and p_input not between 0 and 10000 or p_output is not null and p_output not between 0 and 1000 then raise exception 'Invalid usage';end if;
 update private.console_investor_ai set metrics=p_metrics,status=case when p_metrics is null then 'failed'else 'completed'end,input_tokens=p_input,output_tokens=p_output,cost_usd=case when p_input is not null and p_output is not null then(p_input*input_price+p_output*output_price)/1000000 end,completed_at=now()where id=p_id and staff_user_id=p_user and status='pending'and created_at>now()-interval '3 minutes'and exists(select 1 from public.staff_members where user_id=p_user and active and role='owner');finished:=found;
 if finished then insert into public.staff_activity_log(staff_user_id,action,outcome)values(p_user,'investor_ai_finished','allowed');end if;return finished;
end $$;
revoke all on function private.console_investor_ai_finish(uuid,uuid,jsonb,integer,integer)from public,anon,authenticated,console_backend;grant execute on function private.console_investor_ai_finish(uuid,uuid,jsonb,integer,integer)to service_role;
create function public.console_investor_ai_finish(p_id uuid,p_user uuid,p_metrics jsonb,p_input integer,p_output integer)returns boolean language sql security invoker set search_path=''as $$select private.console_investor_ai_finish(p_id,p_user,p_metrics,p_input,p_output)$$;
revoke all on function public.console_investor_ai_finish(uuid,uuid,jsonb,integer,integer)from public,anon,authenticated;grant execute on function public.console_investor_ai_finish(uuid,uuid,jsonb,integer,integer)to service_role;
