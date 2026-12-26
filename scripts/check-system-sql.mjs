const {PGlite}=await import(process.env.VIMBRE_PGLITE_MODULE||'@electric-sql/pglite')
import fs from 'node:fs'
process.on('uncaughtException',e=>{console.error(e.message,e.where||'',e.position,e.internalPosition,e.internalQuery);process.exit(1)})
const db=new PGlite()
await db.exec(`create role anon;create role authenticated;create role service_role;create schema private;create schema auth;
create function auth.jwt()returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid()returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb,last_sign_in_at timestamptz);
create table auth.mfa_factors(id uuid primary key,user_id uuid,status text);
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now(),factor_id uuid,not_after timestamptz);
create table public.companies(id uuid primary key default gen_random_uuid(),name text,contact_email text,created_by uuid,created_at timestamptz default now());
create table public.profiles(id uuid primary key,company_id uuid,full_name text,email text,role text,department_id uuid,active boolean default true,created_at timestamptz default now());
create table public.invitations(id uuid primary key,company_id uuid,email text,full_name text,role text,department_id uuid,status text,expires_at timestamptz,invited_user_id uuid,last_requested_at timestamptz);
grant usage on schema auth,private to authenticated;grant execute on function auth.uid(),auth.jwt()to authenticated;`)
for(const file of ['20261022060908_console_foundation.sql','20261023090000_console_staff_management.sql','20261023120000_stage_one_workflows.sql'])await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'))
await db.exec('alter table public.staff_activity_log add column target_type text,add column target_id uuid,add column changes jsonb;')
for(const file of ['04_staff_access.sql','05_staff_auth_bootstrap.sql','06_billing_sync.sql','07_account_actions.sql'])await db.exec(fs.readFileSync('supabase/proposals/'+file,'utf8'))
await db.exec('create trigger on_auth_user_created after insert on auth.users for each row execute function private.bootstrap_company_user();')

await db.exec(`create schema net;create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)returns bigint language sql as $$select 1::bigint$$;create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);insert into vault.decrypted_secrets values('myday_dispatch_token','fixture token');create table private.task_delivery_config(singleton boolean,token_hash text);insert into private.task_delivery_config values(true,'fixture-hash');grant usage on schema private to service_role;create schema cron;create table cron.job(jobname text,active boolean);insert into cron.job values('vimbre-console-reporting',true);alter table public.invitations add column created_at timestamptz default now();
create table public.actions(id uuid primary key default gen_random_uuid(),company_id uuid,status text,completed_at timestamptz,created_at timestamptz default now(),deleted_at timestamptz,context_added_at timestamptz,due_at timestamptz,title text);
create table public.decisions(id uuid primary key default gen_random_uuid(),company_id uuid,created_at timestamptz default now(),deleted_at timestamptz,reason text);
create table public.role_profiles(id uuid primary key default gen_random_uuid(),company_id uuid,holder_id uuid);
create table public.role_items(id uuid primary key default gen_random_uuid(),company_id uuid,role_id uuid,kind text,deleted_at timestamptz,created_at timestamptz default now(),details text);
create table public.activity_log(id uuid primary key default gen_random_uuid(),company_id uuid,actor_id uuid,record_id uuid,record_type text,action text,created_at timestamptz default now());
create table public.capture_items(id uuid primary key default gen_random_uuid(),company_id uuid,origin text,status text,reviewed_at timestamptz,payload jsonb);
create table public.ai_models(id uuid primary key,model_name text);
create table public.ai_usage(id uuid primary key default gen_random_uuid(),company_id uuid,task text,model_id uuid,status text,created_at timestamptz default now(),input_tokens bigint,output_tokens bigint,cost numeric,cost_is_estimate boolean,attempts jsonb,prompt text);
`)
for(const f of ['08_stage_two_storage.sql','09_stage_two_snapshots.sql','10_stage_two_reports.sql','11_stage_two_digest.sql','12_stage_two_today.sql','13_stage_two_billing_seats.sql'])await db.exec(fs.readFileSync('supabase/proposals/'+f,'utf8'))
await db.exec(`
alter table cron.job add column jobid bigint generated always as identity,add column schedule text,add column command text;
create table cron.job_run_details(jobid bigint,runid bigint,start_time timestamptz,end_time timestamptz,status text,return_message text,command text);
create table private.console_mail_queue(status text,created_at timestamptz);
create table private.task_mail_queue(state text,created_at timestamptz,title text);
create table private.myday_delivery_jobs(kind text,state text,created_at timestamptz,body text);
create table private.billing_trial_mail(state text,due_at timestamptz);
create table private.capture_queue(state text,created_at timestamptz,error text);
create table public.email_log(status text,created_at timestamptz,recipient text);
`)
await db.exec(fs.readFileSync('supabase/proposals/console_system_status.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261226080000_console_system_status_speed.sql','utf8'))
const owner=crypto.randomUUID(),factor=crypto.randomUUID(),sid=crypto.randomUUID()
await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)values($1,'owner@example.invalid',now(),'{\"full_name\":\"Owner\",\"company_name\":\"Fixture\"}')",[owner])
await db.query("insert into public.staff_members(user_id,full_name,role)values($1,'Owner','owner')",[owner])
await db.query("insert into auth.mfa_factors values($1,$2,'verified')",[factor,owner])
await db.query('insert into auth.sessions(id,user_id,factor_id)values($1,$2,$3)',[sid,owner,factor])
const claims={sub:owner,aal:'aal2',session_id:sid}
async function setClaims(c){await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(c)])}
async function rpc(){await db.exec('set role authenticated');try{return(await db.query('select public.console_system_status()result')).rows[0].result}finally{await db.exec('reset role')}}
function assert(v,msg){if(!v)throw Error(msg)}
await setClaims(claims)
await db.exec(`insert into private.task_mail_queue values('failed',now(),'PRIVATE TASK CANARY'),('failed',now()-interval '25 hours','PRIVATE OLD TASK'),('sent',now(),'PRIVATE SENT TASK');
insert into private.myday_delivery_jobs values('briefing','uncertain',now(),'PRIVATE EMAIL CANARY'),('push','failed',now(),'PRIVATE PUSH');
insert into public.email_log values('failed',now(),'PRIVATE RECIPIENT');
insert into private.capture_queue values('failed',now(),'PRIVATE RAW ERROR');
insert into public.ai_usage(status,created_at,prompt)values('failed',now(),'PRIVATE PROMPT'),('failed',now()-interval '25 hours','PRIVATE OLD PROMPT'),('pending',now(),'PRIVATE PENDING');
insert into cron.job(jobname,active,schedule,command)values('vimbre-myday-every-minute',true,'* * * * *','PRIVATE CRON SECRET'),('vimbre-role-reviews',true,'15 8 * * *','PRIVATE CRON SECRET'),('vimbre-device-push-minute',false,'* * * * *','PRIVATE CRON SECRET');
insert into cron.job_run_details values((select jobid from cron.job where jobname='vimbre-myday-every-minute'),1,now()-interval '2 minutes',now(),'failed','PRIVATE PROVIDER ERROR','PRIVATE COMMAND');
insert into cron.job_run_details values((select jobid from cron.job where jobname='vimbre-role-reviews'),2,now()-interval '25 hours',now()-interval '25 hours','succeeded','PRIVATE CONTENT','PRIVATE COMMAND');`)
let r=await rpc();assert(r.ok,'Owner '+JSON.stringify(r));assert(!Object.hasOwn(r.data,'jobs'),'Owner summary only');assert(r.data.channels.length===8,'All eight monitored channels');assert(r.data.channels.find(c=>c.kind==='task_reminders').failed===1,'24 hour creation window');assert(r.data.channels.find(c=>c.kind==='myday_email').uncertain===1,'Uncertain separate');assert(r.data.channels.find(c=>c.kind==='device_push').failed===1,'Push separate from email');assert(r.data.ai.failed===1&&r.data.ai.pending===1,'AI metadata counts');assert(r.data.scheduled.total===12&&r.data.scheduled.needs_attention===11,'Expected jobs missing/failing/paused are flagged; daily job within grace is not');assert(!JSON.stringify(r).includes('PRIVATE'),'No content reaches Owner');
for(const role of ['support','engineering','finance','growth','customer_success']){await db.query('update public.staff_members set role=$1 where user_id=$2',[role,owner]);r=await rpc();assert(Boolean(r.ok)===['support','engineering'].includes(role),role+' matrix');if(r.ok){assert(Object.hasOwn(r.data,'jobs')===(role==='engineering'),role+' detail scope');assert(!JSON.stringify(r).includes('PRIVATE'),role+' privacy');if(role==='engineering'){assert(r.data.jobs.find(j=>j.name==='Task reminders').state==='failed','Latest failed job');assert(r.data.jobs.find(j=>j.name==='Role reviews').state==='succeeded','Daily cadence');assert(r.data.jobs.find(j=>j.name==='Device notifications').state==='disabled','Paused explicit')}}}
await db.query("update public.staff_members set role='engineering'where user_id=$1",[owner]);await db.exec("insert into cron.job_run_details values((select jobid from cron.job where jobname='vimbre-myday-every-minute'),3,now(),now(),'succeeded','PRIVATE RESULT','PRIVATE COMMAND')");r=await rpc();let job=r.data.jobs.find(j=>j.name==='Task reminders');assert(job.state==='succeeded'&&job.failed_runs===1,'Recovery preserves historical failed count');await db.exec("update cron.job_run_details set start_time=now()-interval '7 minutes'where runid=3");r=await rpc();assert(r.data.jobs.find(j=>j.name==='Task reminders').state==='failed','Latest start selects actual latest run');await db.exec("update cron.job_run_details set start_time=now()-interval '10 minutes'where runid=1");r=await rpc();assert(r.data.jobs.find(j=>j.name==='Task reminders').state==='no_recent_run','Minute job grace');
await db.exec("delete from public.staff_permissions where role='engineering'and page='system'");r=await rpc();assert(r.code==='access_denied','Explicit page permission enforced');await db.exec("insert into public.staff_permissions values('engineering','system','full')");
await setClaims({...claims,aal:'aal1'});r=await rpc();assert(r.code==='mfa_required','MFA enforced');await setClaims(claims);await db.query("update public.staff_console_sessions set last_activity_at=now()-interval '31 minutes'where session_id=$1",[sid]);r=await rpc();assert(r.code==='session_expired','Idle expiry enforced');await db.query('update public.staff_console_sessions set revoked=false,last_activity_at=now()where session_id=$1',[sid]);await db.query('update public.staff_members set active=false where user_id=$1',[owner]);r=await rpc();assert(r.code==='access_denied','Inactive denied');await setClaims({});r=await rpc();assert(!r.ok,'Anonymous denied');
assert(!(await db.query("select has_table_privilege('console_backend','public.actions','select')v")).rows[0].v,'No content table grant');assert((await db.query("select count(*)::int n from public.staff_activity_log where action='system'and outcome='denied'")).rows[0].n>=3,'Denials audited');
console.log('System status: six roles, actual MFA/session guards, safe metadata, time windows, job cadence/recovery, uncertain outcomes, denial audit and content isolation passed.')
await db.close()
