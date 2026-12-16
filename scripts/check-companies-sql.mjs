const {PGlite}=await import(process.env.VIMBRE_PGLITE_MODULE||'@electric-sql/pglite')
import fs from 'node:fs'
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
create table private.billing_live_accounts(company_id uuid primary key,status text,price_id text,fixture_plan text default 'free');
create table private.billing_plan_choices(company_id uuid primary key);
create function private.billing_effective_plan(company uuid)returns text language sql stable as $$select coalesce((select fixture_plan from private.billing_live_accounts where company_id=company),'free')$$;
create table public.activity_log(company_id uuid,created_at timestamptz);
create table public.actions(company_id uuid,title text,details text);
create table private.console_company_daily(company_id uuid,day date,active_people int,decisions int,context_added int,roles_filled int,done_tasks int,role_views int);
`)
await db.exec(fs.readFileSync('supabase/migrations/20261216093000_console_support_spam_archive.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261216100000_company_summary_excludes_spam_archive.sql','utf8'))
const owner=crypto.randomUUID(),factor=crypto.randomUUID(),sid=crypto.randomUUID(),company=crypto.randomUUID()
await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)values($1,'owner@example.invalid',now(),$2)",[owner,{full_name:'Owner',company_name:'Owner company'}])
await db.query("insert into public.staff_members(user_id,full_name,role)values($1,'Owner','owner')",[owner])
await db.query("insert into auth.mfa_factors values($1,$2,'verified')",[factor,owner])
await db.query('insert into auth.sessions(id,user_id,factor_id)values($1,$2,$3)',[sid,owner,factor])
await db.query("insert into public.companies(id,name)values($1,'Target company')",[company])
await db.query("insert into private.billing_live_accounts(company_id,status,price_id,fixture_plan)values($1,'active','price_fixture','growth')",[company])
await db.query("insert into private.console_company_daily values($1,current_date,2,4,3,2,5,1)",[company])
await db.query("insert into public.console_support_tickets(company_id,subject,category,status)values($1,'Allowed bug','bug','new'),($1,'Other support','how_to','resolved')",[company])
await db.query("insert into public.console_support_tickets(company_id,subject,category,status)values($1,'Spam ticket','other','new'),($1,'Archived ticket','other','new')",[company])
await db.query("update public.console_support_tickets set spam_at=now() where company_id=$1 and subject='Spam ticket'",[company])
await db.query("update public.console_support_tickets set archived_at=now() where company_id=$1 and subject='Archived ticket'",[company])
await db.query("insert into public.actions values($1,'NEVER RETURN CUSTOMER TASK','NEVER RETURN CUSTOMER NOTES')",[company])
const claims={sub:owner,aal:'aal2',session_id:sid}
async function setClaims(c){await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(c)])}
async function rpc(id=null,search='',page=0){await db.exec('set role authenticated');try{return(await db.query('select public.console_company_workspace($1,$2,$3)result',[id,search,page])).rows[0].result}finally{await db.exec('reset role')}}
function assert(value,text){if(!value)throw Error(text)}
await setClaims(claims)
let r=await rpc(company);assert(r.ok,'Owner detail '+JSON.stringify(r));assert(r.data.plan_name==='Growth'&&r.data.seat_limit===50,'Shared plan and cap');assert(r.data.open_tickets===1,'Resolved excluded from open count');assert(r.data.usage.done_tasks===5,'Approved usage snapshot');assert(r.data.support_tickets.length===2,'Owner ticket metadata');assert(r.data.support_tickets.every(t=>!['Spam ticket','Archived ticket'].includes(t.subject)),'Spam and archived tickets are excluded from company detail');assert(!JSON.stringify(r).includes('NEVER RETURN'),'No customer content');assert((await db.query("select has_table_privilege('console_backend','public.actions','select')allowed")).rows[0].allowed===false,'No content grant')
r=await rpc(null,'Target');assert(r.ok&&r.data.length===1,'Search');r=await rpc(null,'absent');assert(r.ok&&r.data.length===0,'Empty search');r=await rpc(null,'',-1);assert(!r.ok&&r.code==='invalid_input','Page validation')
await db.exec("insert into public.companies(id,name)select gen_random_uuid(),'Page fixture '||n from generate_series(1,30)n");r=await rpc(null,'Page fixture',0);assert(r.data.length===26,'Page includes lookahead');r=await rpc(null,'Page fixture',1);assert(r.data.length===5,'Second page uses correct offset')
await db.query("update public.staff_members set role='growth'where user_id=$1",[owner]);r=await rpc(company);assert(r.ok,'Growth companies allowed');assert(!('plan_name'in r.data)&&!('seat_limit'in r.data)&&r.data.billing===null,'Growth billing redacted on server');assert(r.data.account_status==='open','Growth status does not reveal billing');assert(r.data.support_tickets.length===0,'Growth no ticket subjects');assert(r.data.usage.done_tasks===5,'Growth aggregate access')
await db.query("update public.staff_members set role='finance'where user_id=$1",[owner]);r=await rpc(company);assert(r.ok&&r.data.usage===null&&r.data.support_tickets.length===0,'Finance no health or support content')
await db.query("update public.staff_members set role='engineering'where user_id=$1",[owner]);r=await rpc(company);assert(r.ok&&r.data.support_tickets.length===1&&r.data.support_tickets[0].category==='bug','Engineering bug scope');assert(r.data.usage===null,'Engineering no health report')
await db.query("update public.staff_members set role='support'where user_id=$1",[owner]);r=await rpc(company);assert(r.ok&&r.data.support_tickets.length===2&&r.data.notes.length===0,'Support scope')
await setClaims({...claims,aal:'aal1'});r=await rpc(company);assert(!r.ok&&r.code==='mfa_required','MFA enforced')
await setClaims(claims);await db.query("update public.staff_console_sessions set last_activity_at=now()-interval '31 minutes'where session_id=$1",[sid]);r=await rpc(company);assert(!r.ok&&r.code==='session_expired','Idle expiry enforced')
await db.query('update public.staff_console_sessions set revoked=false,last_activity_at=now()where session_id=$1',[sid]);await db.query('update public.staff_members set active=false where user_id=$1',[owner]);r=await rpc(company);assert(!r.ok,'Inactive staff denied')
await db.exec('set role authenticated');let denied=false;try{await db.query('select private.console_company_summary($1,$2)',[company,'owner'])}catch{denied=true}finally{await db.exec('reset role')}assert(denied,'Projection helper is not directly callable')
await db.exec('set role anon');denied=false;try{await db.query('select public.console_company_workspace($1)',[company])}catch{denied=true}finally{await db.exec('reset role')}assert(denied,'Anonymous denied')
console.log('Passed: search, empty results, plan/cap mapping, open counts, usage, Owner/Growth/Finance/Support/Engineering scopes, MFA, idle expiry, inactive staff, private helper and anonymous denial. Isolated fixture database only.')
await db.close()
