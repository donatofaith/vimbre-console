import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
const db=new PGlite()
await db.exec(`create role anon;create role authenticated;create role service_role;create schema private;create schema auth;
create function auth.jwt()returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid()returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb,last_sign_in_at timestamptz);
create table auth.mfa_factors(id uuid primary key,user_id uuid,status text);
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now(),factor_id uuid,not_after timestamptz);
create table public.companies(id uuid primary key default gen_random_uuid(),name text,created_at timestamptz default now());
create table public.profiles(id uuid primary key,company_id uuid,full_name text,email text,role text,active boolean default true,created_at timestamptz default now());
grant usage on schema auth,private to authenticated;grant execute on function auth.uid(),auth.jwt()to authenticated;`)
await db.exec(fs.readFileSync('supabase/migrations/20261022060908_console_foundation.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migrations/20261225090000_console_people_workspace.sql','utf8'))
const owner=crypto.randomUUID(),factor=crypto.randomUUID(),sid=crypto.randomUUID(),co1=crypto.randomUUID(),co2=crypto.randomUUID()
await db.query("insert into auth.users(id,email,email_confirmed_at,last_sign_in_at)values($1,'staff@example.invalid',now(),now())",[owner])
await db.query("insert into public.staff_members(user_id,full_name,role)values($1,'Fixture staff','owner')",[owner])
await db.query("insert into auth.mfa_factors values($1,$2,'verified')",[factor,owner])
await db.query("insert into auth.sessions(id,user_id,factor_id)values($1,$2,$3)",[sid,owner,factor])
await db.query("insert into public.companies(id,name)values($1,'Alpha company'),($2,'Beta company')",[co1,co2])
for(let i=0;i<40;i++){
 const id=crypto.randomUUID(),co=i<30?co1:co2,role=['hr_admin','manager','employee'][i%3]
 const last=i%4===0?null:i%4===1?new Date(Date.now()-20*86400000).toISOString():new Date(Date.now()-2*86400000).toISOString()
 await db.query('insert into auth.users(id,email,email_confirmed_at,last_sign_in_at)values($1,$2,now(),$3)',[id,'person'+String(i).padStart(2,'0')+'@example.invalid',last])
 await db.query('insert into public.profiles(id,company_id,full_name,email,role,active,created_at)values($1,$2,$3,$4,$5,true,now()-($6::text||\' days\')::interval)',[id,co,'Person '+String(i).padStart(2,'0'),'person'+String(i).padStart(2,'0')+'@example.invalid',role,i])
}
const claims={sub:owner,aal:'aal2',session_id:sid}
async function setClaims(value){await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(value)])}
async function rpc(args={}){await db.exec('set role authenticated');try{return(await db.query('select public.console_people_workspace($1,$2,$3,$4,$5,$6,$7) result',[args.search??'',args.activity??'all',args.role??'',args.company??null,args.sort??'joined',args.desc??true,args.page??0])).rows[0].result}finally{await db.exec('reset role')}}
function assert(value,label){if(!value)throw Error(label)}
await setClaims(claims)
let r=await rpc()
assert(r.ok,'Owner access')
assert(r.data.rows.length===25&&r.data.matching===40,'25 row page and global matching count')
assert(r.data.total_people===40&&r.data.total_companies===2,'Global totals')
assert(r.data.roles.reduce((n,x)=>n+x.count,0)===40,'Global role totals')
assert(r.data.activity.all===40&&r.data.activity.never===10&&r.data.activity.quiet===10&&r.data.activity.active===20,'Global activity counts')
assert(r.data.companies.length===2&&r.data.companies.every(x=>x.id&&x.name),'Company filter options')
assert(Object.keys(r.data.rows[0]).sort().join(',')==='active,company,company_id,email,full_name,id,last_sign_in_at,role','Explicit people projection')
assert(!JSON.stringify(r).match(/decision|task|note|prompt|document/i),'No customer content in response')
r=await rpc({page:1});assert(r.ok&&r.data.rows.length===15&&r.data.rows[0].id!==null,'Second page')
r=await rpc({search:'Person 0',role:'manager'});assert(r.ok&&r.data.matching===3,'Search and role filters')
r=await rpc({company:co1,activity:'never'});assert(r.ok&&r.data.matching===8&&r.data.activity.all===30,'Company and activity filters; activity totals ignore activity selection')
r=await rpc({activity:'quiet'});assert(r.ok&&r.data.matching===10,'Quiet activity filter')
r=await rpc({sort:'full_name',desc:false});assert(r.data.rows[0].full_name==='Person 00','Ascending sort')
r=await rpc({sort:'full_name',desc:true});assert(r.data.rows[0].full_name==='Person 39','Descending sort')
for(const sort of ['joined','company','role','last_sign_in_at']){r=await rpc({sort});assert(r.ok&&r.data.rows.length===25,'Allowed sort '+sort)}
for(const role of ['owner','support','customer_success','engineering']){await db.query('update public.staff_members set role=$1 where user_id=$2',[role,owner]);r=await rpc();assert(r.ok,'Allowed staff role '+role)}
for(const role of ['finance','growth']){await db.query('update public.staff_members set role=$1 where user_id=$2',[role,owner]);r=await rpc();assert(!r.ok&&r.code==='access_denied','Denied staff role '+role)}
await db.query("update public.staff_members set role='owner'where user_id=$1",[owner])
for(const [args,label] of [[{sort:'password'},'sort'],[{activity:'unknown'},'activity'],[{role:'owner'},'profile role']]){r=await rpc(args);assert(!r.ok&&r.code==='invalid_input','Invalid '+label)}
await setClaims({...claims,aal:'aal1'});r=await rpc();assert(!r.ok&&r.code==='mfa_required','Missing MFA')
await setClaims(claims);await db.query("update auth.sessions set not_after=now()-interval '1 minute'where id=$1",[sid]);r=await rpc();assert(!r.ok&&r.code==='session_expired','Expired Auth session')
assert((await db.query("select count(*)::int n from public.staff_activity_log where outcome='denied'")).rows[0].n>=2,'Denied access is audited')
console.log('Passed: six staff roles, denied access and audit, MFA, expired session, search, role/company/activity filters, activity counts, global totals, company list, explicit metadata projection, sorting, paging and invalid input. Isolated PGlite only; no hosted database was contacted.')
await db.close()
