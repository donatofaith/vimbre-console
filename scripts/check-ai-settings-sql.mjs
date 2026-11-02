const {PGlite}=await import(process.env.VIMBRE_PGLITE_MODULE||'@electric-sql/pglite')
import fs from 'node:fs'
process.on('uncaughtException',e=>{console.error(e.message,e.position,e.where||'');process.exit(1)})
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


await db.exec(`
create table public.ai_models(id uuid primary key default gen_random_uuid(),provider text not null,model_name text not null,input_price_per_million numeric not null,output_price_per_million numeric not null,enabled boolean not null default false);
create table public.ai_task_routes(task text primary key,primary_model_id uuid not null references public.ai_models(id),fallback_model_id uuid references public.ai_models(id),max_output_tokens integer not null,temperature numeric,enabled boolean not null);
create table public.ai_limits(plan text primary key,daily_request_limit integer,monthly_request_limit integer,daily_cost_limit numeric,monthly_cost_limit numeric,enabled boolean not null default true);
create table public.ai_company_limits(company_id uuid primary key,daily_request_limit integer,monthly_request_limit integer,daily_cost_limit numeric,monthly_cost_limit numeric,enabled boolean not null,plan text);
create table public.ai_usage(id uuid primary key default gen_random_uuid(),request_id uuid,company_id uuid,user_id uuid,task text,model_id uuid,fingerprint text,reserved_cost numeric,route_snapshot jsonb,status text default 'pending',cost numeric,created_at timestamptz default now(),prompt text);
create table public.actions(title text);
create function private.myday_enabled(uuid,text)returns boolean language sql as $$select true$$;
create function private.billing_ai_allowed(uuid)returns boolean language sql as $$select true$$;
create function private.billing_effective_plan(uuid)returns text language sql as $$select 'free'::text$$;
`)
await db.exec(fs.readFileSync('scripts/fixtures/ai-gateway-begin.sql','utf8'))
await db.exec(fs.readFileSync('supabase/proposals/console_ai_settings.sql','utf8'))
const owner=crypto.randomUUID(),factor=crypto.randomUUID(),sid=crypto.randomUUID(),primary=crypto.randomUUID(),backup=crypto.randomUUID(),disabled=crypto.randomUUID()
await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)values($1,'owner@example.invalid',now(),'{\"full_name\":\"Owner\",\"company_name\":\"Fixture\"}')",[owner])
await db.query("insert into public.staff_members(user_id,full_name,role)values($1,'Owner','owner')",[owner]);await db.query("insert into auth.mfa_factors values($1,$2,'verified')",[factor,owner]);await db.query('insert into auth.sessions(id,user_id,factor_id)values($1,$2,$3)',[sid,owner,factor])
const company=(await db.query('select company_id from public.profiles where id=$1',[owner])).rows[0].company_id
await db.query("insert into public.ai_models values($1,'anthropic','Fixture low cost',0.1,0.5,true),($2,'anthropic','Fixture backup',2,10,true),($3,'anthropic','Fixture disabled',1,2,false)",[primary,backup,disabled]);await db.query("insert into public.ai_task_routes values('fixture_route',$1,$2,1024,null,true)",[primary,backup]);await db.exec("insert into public.ai_limits values('free',3,15,1,2,true),('trial',15,100,1,2,true),('enterprise',null,null,null,null,true)");await db.query("insert into public.ai_company_limits values($1,0,0,0,0,true,'free')",[company]);
const claims={sub:owner,aal:'aal2',session_id:sid}
async function setClaims(c){await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(c)])}
async function rpc(action='list',key='',revision='',values={}){await db.exec('set role authenticated');try{return(await db.query('select public.console_ai_settings($1,$2,$3,$4)result',[action,key,revision,values])).rows[0].result}finally{await db.exec('reset role')}}
function assert(v,msg){if(!v)throw Error(msg)}
const values=row=>Object.fromEntries(Object.entries(row).filter(([k])=>!['revision','task','plan'].includes(k)))
await setClaims(claims);let r=await rpc();assert(r.ok,'Owner list '+JSON.stringify(r));let route=r.data.routes[0],free=r.data.limits.find(l=>l.plan==='free');assert(r.data.models.length===3&&r.data.history.length===0,'Configuration only');
const reserve=async()=>((await db.query("select private.ai_gateway_begin($1,$2,'fixture_route',$3)result",[owner,crypto.randomUUID(),'a'.repeat(64)])).rows[0].result)
let before=await reserve();assert(before.ok&&before.route.max_output_tokens===1024,'Original app consumer');
r=await rpc('save_route',route.task,route.revision,{...values(route),max_output_tokens:2048});assert(r.ok,'Save route '+JSON.stringify(r));let after=await reserve();assert(after.ok&&after.route.max_output_tokens===2048,'Actual consumer uses saved route');assert((await db.query('select route_snapshot from public.ai_usage where id=$1',[before.usage_id])).rows[0].route_snapshot.max_output_tokens===1024,'Existing reservation snapshot immutable');r=await rpc('save_route',route.task,route.revision,{...values(route),max_output_tokens:512});assert(r.code==='conflict','Stale edit denied');
r=await rpc();route=r.data.routes[0];assert(r.data.history[0].changes.old.max_output_tokens===1024&&r.data.history[0].changes.new.max_output_tokens===2048,'Before and after audit');
for(const bad of [{...values(route),fallback_model_id:primary},{...values(route),primary_model_id:disabled},{...values(route),max_output_tokens:0},{...values(route),max_output_tokens:1.5},{...values(route),temperature:1.1},{...values(route),enabled:'true'},{...values(route),prompt:'PRIVATE CANARY'}]){r=await rpc('save_route',route.task,route.revision,bad);assert(!r.ok,'Bad route rejected '+JSON.stringify(bad))}
r=await rpc('save_limit','free',free.revision,{...values(free),daily_request_limit:2});assert(r.ok,'Save free limit');after=await reserve();assert(after.code==='limit_reached','Actual consumer uses new plan limit; usage retained');
r=await rpc();free=r.data.limits.find(l=>l.plan==='free');for(const bad of [{...values(free),daily_cost_limit:-1},{...values(free),monthly_request_limit:0},{...values(free),daily_request_limit:null},{...values(free),enabled:null}]){assert(!(await rpc('save_limit','free',free.revision,bad)).ok,'Invalid plan limit rejected')}
let trial=r.data.limits.find(l=>l.plan==='trial');assert((await rpc('save_limit','trial',trial.revision,{...values(trial),daily_request_limit:16})).code==='trial_limit_fixed','Approved trial cap fixed');let enterprise=r.data.limits.find(l=>l.plan==='enterprise');assert((await rpc('save_limit','enterprise',enterprise.revision,{...values(enterprise),daily_request_limit:20})).code==='company_limits_required','Enterprise no global override');
for(const role of ['engineering','support','finance','growth','customer_success']){await db.query('update public.staff_members set role=$1 where user_id=$2',[role,owner]);r=await rpc();assert(Boolean(r.ok)===(role==='engineering'),role+' list matrix');if(role!=='engineering')assert((await rpc('save_limit','free',free.revision,{...values(free),enabled:false})).code==='access_denied',role+' writes denied')}
await db.query("update public.staff_members set role='engineering'where user_id=$1",[owner]);r=await rpc();free=r.data.limits.find(l=>l.plan==='free');assert((await rpc('save_limit','free',free.revision,{...values(free),enabled:false})).ok,'Engineering write allowed');assert((await reserve()).code==='not_configured','Plan pause consumed');await db.exec("delete from public.staff_permissions where role='engineering'and page='ai_settings'");assert((await rpc()).code==='access_denied','Page permission required');await db.exec("insert into public.staff_permissions values('engineering','ai_settings','full')");
await setClaims({...claims,aal:'aal1'});assert((await rpc()).code==='mfa_required','MFA');await setClaims(claims);await db.query("update public.staff_console_sessions set last_activity_at=now()-interval '31 minutes'where session_id=$1",[sid]);assert((await rpc()).code==='session_expired','Idle expiry');await db.query('update public.staff_console_sessions set revoked=false,last_activity_at=now()where session_id=$1',[sid]);await db.query('update public.staff_members set active=false where user_id=$1',[owner]);assert((await rpc()).code==='access_denied','Inactive denied');await setClaims({});assert(!(await rpc()).ok,'Anonymous denied');
assert(!(await db.query("select has_table_privilege('console_backend','public.actions','select')v")).rows[0].v,'No customer content grant');assert((await db.query("select count(*)::int n from public.staff_activity_log where action='ai_settings'and outcome='denied'")).rows[0].n>=5,'Denied attempts audited');assert(!(await db.query("select has_table_privilege('authenticated','public.ai_task_routes','update')v")).rows[0].v,'No direct browser config writes');
console.log('AI settings: real guards, all roles, page grants, validation, stale conflicts, audit, immutable reservations, actual plan/route consumption, MFA and idle expiry passed. No model called.')
await db.close()
