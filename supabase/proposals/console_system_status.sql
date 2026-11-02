-- Operational counts only. No content, provider messages, cron commands or secrets.
create function private.console_system_status()returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC'as $$
declare gate jsonb;staff_role text;channels jsonb;jobs jsonb;ai jsonb;result jsonb;
begin
 -- Require a positive result from the unchanged membership/MFA/session guard.
 gate:=private.console_request('self','',0);
 if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;
 select role into staff_role from public.staff_members where user_id=auth.uid()and active;
 if staff_role is null or staff_role not in('owner','support','engineering')or not exists(select 1 from public.staff_permissions where role=staff_role and page='system')then
  insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'system','denied');
  return jsonb_build_object('ok',false,'code','access_denied');
 end if;
 with operational as(
  select 'task_reminders' kind,state,created_at from private.task_mail_queue where created_at>=now()-interval '24 hours'
  union all select 'myday_email',state,created_at from private.myday_delivery_jobs where kind<>'push'and created_at>=now()-interval '24 hours'
  union all select 'device_push',state,created_at from private.myday_delivery_jobs where kind='push'and created_at>=now()-interval '24 hours'
  union all select 'support_email',status,created_at from private.console_mail_queue where created_at>=now()-interval '24 hours'
  union all select 'owner_digest',status,created_at from private.console_digest_queue where created_at>=now()-interval '24 hours'
  union all select 'invitations',status,created_at from public.email_log where created_at>=now()-interval '24 hours'
  union all select 'billing_email',state,due_at from private.billing_trial_mail where due_at>=now()-interval '24 hours'and due_at<=now()
  union all select 'capture_jobs',state,created_at from private.capture_queue where created_at>=now()-interval '24 hours'
 ),kinds as(select unnest(array['task_reminders','myday_email','device_push','support_email','owner_digest','invitations','billing_email','capture_jobs'])kind)
 select jsonb_agg(jsonb_build_object('kind',k.kind,'total',s.total,'failed',s.failed,'uncertain',s.uncertain,'pending',s.pending,'in_progress',s.in_progress,'accepted',s.accepted,'last_recorded_at',s.last_recorded_at)order by k.kind)into channels
 from kinds k cross join lateral(select count(*)total,count(*)filter(where state in('failed','rejected'))failed,count(*)filter(where state='uncertain')uncertain,count(*)filter(where state in('pending','queued','requested'))pending,count(*)filter(where state in('claimed','sending'))in_progress,count(*)filter(where state in('sent','accepted','success'))accepted,max(created_at)last_recorded_at from operational where kind=k.kind)s;
 select jsonb_build_object('total',count(*),'failed',count(*)filter(where status='failed'),'pending',count(*)filter(where status='pending'),'last_recorded_at',max(created_at))into ai from public.ai_usage where created_at>=now()-interval '24 hours';
 with expected(name,label,grace_minutes)as(values
 ('vimbre-myday-every-minute','Task reminders',5),('vimbre-role-schedules','Role schedules',5),('vimbre-handover-activation','Handover activation',5),('vimbre-console-broadcasts','Announcements',5),('vimbre-console-reporting','Console reporting',5),('myday-suite-minute','My Day delivery',5),('vimbre-role-reviews','Role reviews',2160),('handover-client-reminders','Handover reminders',45),('cover-duties-notices','Cover notices',45),('vimbre-billing-trial-reminders','Trial reminders',5),('vimbre-device-push-minute','Device notifications',5),('vimbre-support-reply-mail-minute','Support notifications',5))
 select jsonb_agg(jsonb_build_object('name',e.label,'enabled',coalesce(j.active,false),'last_started_at',r.start_time,'last_finished_at',r.end_time,'state',case when j.jobid is null then 'missing'when not j.active then 'disabled'when r.start_time is null then 'not_recorded'when r.start_time<now()-make_interval(mins=>e.grace_minutes)then 'no_recent_run'when r.status='failed'then 'failed'when r.status='succeeded'then 'succeeded'when r.status in('running','starting')then 'running'else 'unknown'end,'failed_runs',coalesce(f.failed,0),'grace_minutes',e.grace_minutes)order by e.label)into jobs
 from expected e left join cron.job j on j.jobname=e.name
 left join lateral(select start_time,end_time,status from cron.job_run_details where jobid=j.jobid and start_time>=now()-interval '48 hours'order by start_time desc,runid desc limit 1)r on true
 left join lateral(select count(*)filter(where status='failed')failed from cron.job_run_details where jobid=j.jobid and start_time>=now()-interval '24 hours')f on true;
 result:=jsonb_build_object('checked_at',now(),'window_start',now()-interval '24 hours','channels',channels,'ai',ai,'scheduled',jsonb_build_object('total',jsonb_array_length(jobs),'needs_attention',(select count(*)from jsonb_array_elements(jobs)x where x->>'state'not in('succeeded','running')),'failed_runs',(select coalesce(sum((x->>'failed_runs')::bigint),0)from jsonb_array_elements(jobs)x)));
 if staff_role='engineering'then result:=result||jsonb_build_object('jobs',jobs);end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'system','allowed');
 return jsonb_build_object('ok',true,'data',result);
end $$;
revoke all on function private.console_system_status()from public,anon,service_role,console_backend;
grant execute on function private.console_system_status()to authenticated;
create function public.console_system_status()returns jsonb language sql security invoker set search_path=''as $$select private.console_system_status()$$;
revoke all on function public.console_system_status()from public,anon,service_role;
grant execute on function public.console_system_status()to authenticated;
