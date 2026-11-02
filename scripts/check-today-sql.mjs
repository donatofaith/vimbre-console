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
await db.exec(fs.readFileSync('supabase/proposals/console_today_workspace.sql','utf8'))
const owner=crypto.randomUUID(),factor=crypto.randomUUID(),sid=crypto.randomUUID()
await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)values($1,'owner@example.invalid',now(),'{\"full_name\":\"Owner\",\"company_name\":\"Fixture\"}')",[owner])
await db.query("insert into public.staff_members(user_id,full_name,role)values($1,'Owner','owner')",[owner])
await db.query("insert into auth.mfa_factors values($1,$2,'verified')",[factor,owner])
await db.query('insert into auth.sessions(id,user_id,factor_id)values($1,$2,$3)',[sid,owner,factor])
const claims={sub:owner,aal:'aal2',session_id:sid}
async function setClaims(c){await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(c)])}
async function rpc(){await db.exec('set role authenticated');try{return(await db.query('select public.console_today_workspace()result')).rows[0].result}finally{await db.exec('reset role')}}
function assert(v,msg){if(!v)throw Error(msg)}
await setClaims(claims)
await db.exec("alter table public.ai_usage alter column company_id set default '11111111-1111-4111-8111-111111111111'::uuid,alter column task set default 'fixture';insert into public.ai_usage(status,cost,created_at)values('completed',12,now()),('pending',999,now()),('completed',900,date_trunc('month',now())-interval '1 day');insert into public.console_support_tickets(subject,category,status)values('Bug fixture','bug','new'),('Help fixture','how_to','new');")
let r=await rpc();assert(r.ok,'Owner '+JSON.stringify(r));assert(r.data.ai_cost_usd===12,'Live month total excludes pending and previous month');assert(r.data.latest_companies.length===1,'Latest metadata');assert(r.data.latest_tickets.length===2,'Latest tickets');assert(r.data.monthly_billing===null,'Unverified billing remains unavailable');assert(r.data.trends.monthly_billing.series.every(p=>p.value===null),'No fabricated finance trend');assert(!r.data.comparisons.active_companies,'Missing comparison omitted');assert(r.data.trends.new_companies.series.length===14,'Fourteen signup dates');assert(r.data.trends.active_companies.series.filter(p=>p.value!==null).length===1,'Missing snapshots stay null');
await db.exec("insert into public.ai_usage(status,cost)values('completed',3)");r=await rpc();assert(r.data.ai_cost_usd===15,'Refresh uses new recorded usage after daily snapshot');
await db.exec("insert into private.console_daily_runs(day,billing_ready)values(current_date-1,true);insert into private.console_ai_daily(day,company_id,task,calls,failed,pending,fallback_calls,input_tokens,output_tokens,cost_usd,estimated)values(current_date-1,'11111111-1111-4111-8111-111111111111','fixture',1,0,0,0,0,0,7,0)");assert(Number((await db.query("select private.console_today_snapshot_value('ai_cost_usd',current_date-1)v")).rows[0].v)===7,'Snapshot is already month to date; never sum cumulative daily snapshots');
await db.exec("insert into public.ai_usage(status,cost)values('completed',null)");r=await rpc();assert(r.data.ai_cost_usd===null,'Unknown cost stays unavailable');
for(const role of ['support','customer_success','growth','engineering','finance']){await db.query('update public.staff_members set role=$1 where user_id=$2',[role,owner]);r=await rpc();assert(r.ok,role+' allowed');assert(Object.hasOwn(r.data,'latest_tickets')===['support','customer_success','engineering'].includes(role),role+' ticket projection');assert(Object.hasOwn(r.data,'monthly_billing')===(role==='finance'),role+' finance projection');assert(Object.hasOwn(r.data,'ai_cost_usd')===['finance','engineering'].includes(role),role+' AI projection');if(role==='engineering')assert(r.data.latest_tickets.length===1&&r.data.latest_tickets[0].category==='bug','Engineering bug-only');assert(!JSON.stringify(r).includes('prompt'),'No AI content')}
await db.query("update public.staff_members set role='owner'where user_id=$1",[owner]);await setClaims({...claims,aal:'aal1'});r=await rpc();assert(r.code==='mfa_required','MFA enforced');await setClaims(claims);await db.query("update public.staff_console_sessions set last_activity_at=now()-interval '31 minutes'where session_id=$1",[sid]);r=await rpc();assert(!r.ok,'Idle expiry enforced');await setClaims({});r=await rpc();assert(!r.ok,'Anonymous denied');
assert(!(await db.query("select has_function_privilege('authenticated','private.console_today_snapshot_value(text,date)','execute')v")).rows[0].v,'Snapshot helper cannot be called directly');
assert(!(await db.query("select has_table_privilege('console_backend','public.actions','select')v")).rows[0].v,'No customer content grant');
console.log('Today: actual guards, role projections, monthly cost, snapshot gaps, unknown billing/cost, MFA, idle expiry and helper isolation passed.')
await db.close()
