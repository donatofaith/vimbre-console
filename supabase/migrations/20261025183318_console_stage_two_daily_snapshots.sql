-- Counts and approved billing metadata only. No content columns are selected.
create function private.console_collect_day()returns void language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare d date:=(now()at time zone 'UTC')::date; m timestamptz:=date_trunc('month',now()at time zone 'UTC')at time zone 'UTC';inserted integer;
begin
 insert into private.console_daily_runs(day,billing_ready)values(d,exists(select 1 from private.console_billing_events where live))on conflict do nothing;get diagnostics inserted=row_count;if inserted=0 then return;end if;
 insert into private.console_company_daily(day,company_id,company_name,joined_at,seats,active_people,last_sign_in,last_progress,decisions,context_added,roles_filled,setup_items,done_tasks,due_tasks,on_time,role_views,capture_kept,capture_reviewed,onboarding_steps,gbp_mrr,gbp_paying,other_paying,trial_end,payment_failed,seat_limit)
 select d,c.id,c.name,c.created_at,
 (select count(*)from public.profiles p where p.company_id=c.id and p.active),
 (select count(distinct a.actor_id)from public.activity_log a join public.profiles p on p.id=a.actor_id and p.active and p.company_id=c.id where a.company_id=c.id and a.created_at>=now()-interval '7 days'),
 (select max(u.last_sign_in_at)from auth.users u join public.profiles p on p.id=u.id where p.company_id=c.id),
 greatest((select max(created_at)from public.decisions where company_id=c.id),(select max(context_added_at)from public.actions where company_id=c.id)),
 (select count(*)from public.decisions where company_id=c.id and deleted_at is null and created_at>=now()-interval '30 days'),
 (select count(*)from public.actions where company_id=c.id and deleted_at is null and context_added_at>=now()-interval '30 days'),
 (select count(distinct r.holder_id)from public.role_profiles r where r.company_id=c.id and exists(select 1 from public.role_items i where i.role_id=r.id and i.kind in('responsibility','workstream')and i.deleted_at is null)),
 (select count(*)from public.actions where company_id=c.id and deleted_at is null)+(select count(*)from public.decisions where company_id=c.id and deleted_at is null),
 (select count(*)from public.actions where company_id=c.id and status='done'and deleted_at is null and completed_at>=now()-interval '30 days'),
 (select count(*)from public.actions where company_id=c.id and status='done'and deleted_at is null and completed_at>=now()-interval '30 days'and due_at is not null),
 (select count(*)from public.actions where company_id=c.id and status='done'and deleted_at is null and completed_at>=now()-interval '30 days'and due_at is not null and completed_at<=due_at),
 (select count(*)from public.activity_log where company_id=c.id and record_type='role_record'and action='view'and actor_id<>record_id and created_at>=now()-interval '30 days'),
 (select count(*)from public.capture_items where company_id=c.id and origin='ai'and status='confirmed'and reviewed_at>=now()-interval '30 days'),
 (select count(*)from public.capture_items where company_id=c.id and origin='ai'and status in('confirmed','discarded')and reviewed_at>=now()-interval '30 days'),
 1+(case when exists(select 1 from public.role_items where company_id=c.id and kind in('responsibility','workstream')and created_at<=c.created_at+interval '14 days')then 1 else 0 end)+(case when exists(select 1 from public.decisions where company_id=c.id and created_at<=c.created_at+interval '14 days')then 1 else 0 end)+(case when exists(select 1 from public.invitations where company_id=c.id and created_at<=c.created_at+interval '14 days')then 1 else 0 end)+(case when exists(select 1 from public.actions where company_id=c.id and completed_at is not null and context_added_at<=c.created_at+interval '14 days')then 1 else 0 end),
 coalesce((select sum(amount_minor::numeric/case when billing_interval='year'then 12 else 1 end)from public.console_billing_subscriptions where company_id=c.id and live and status='active'and currency='gbp'),0),
 exists(select 1 from public.console_billing_subscriptions where company_id=c.id and live and status='active'and currency='gbp'),
 exists(select 1 from public.console_billing_subscriptions where company_id=c.id and live and status='active'and currency<>'gbp'),
 (select max(trial_end)from public.console_billing_subscriptions where company_id=c.id and live and status='trialing'),
 exists(select 1 from public.console_billing_subscriptions where company_id=c.id and live and status in('past_due','unpaid')),
 (select seat_limit from public.console_billing_subscriptions where company_id=c.id and live and status in('active','trialing')order by updated_at desc limit 1)
 from public.companies c;
 insert into private.console_ai_daily(day,company_id,task,calls,failed,pending,fallback_calls,input_tokens,output_tokens,cost_usd,estimated)
 select d,company_id,task,count(*),count(*)filter(where status='failed'),count(*)filter(where status='pending'),count(*)filter(where jsonb_array_length(attempts)>1),sum(input_tokens),sum(output_tokens),coalesce(sum(cost)filter(where status<>'pending'),0),count(*)filter(where cost_is_estimate and status<>'pending')from public.ai_usage where created_at>=m group by company_id,task;
 insert into private.console_ai_models_daily(day,model_id,model_name,calls,input_tokens,output_tokens,cost_usd,estimated)
 select d,mo.id,mo.model_name,count(*),sum((a->>'input_tokens')::bigint),sum((a->>'output_tokens')::bigint),sum((a->>'cost')::numeric),count(*)filter(where(a->>'cost_is_estimate')::boolean)
 from public.ai_usage u cross join lateral jsonb_array_elements(u.attempts)a join public.ai_models mo on mo.id=(a->>'model_id')::uuid where u.created_at>=m group by mo.id,mo.model_name;
end $$;
revoke all on function private.console_collect_day()from public,anon,authenticated,service_role,console_backend;
