import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
const db=new PGlite()
await db.exec(`create schema cron;create table cron.job(jobname text,active boolean);insert into cron.job values('vimbre-console-broadcasts',true);create role anon;create role authenticated;create role service_role;create schema auth;create schema private;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz,raw_user_meta_data jsonb,last_sign_in_at timestamptz);
create table auth.mfa_factors(id uuid primary key,user_id uuid,factor_type text,status text,secret text,created_at timestamptz,updated_at timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz,updated_at timestamptz,factor_id uuid,aal text,not_after timestamptz);
create table public.companies(id uuid primary key default gen_random_uuid(),name text,created_at timestamptz default now());
create table public.profiles(id uuid primary key,company_id uuid,full_name text,email text,active boolean,role text,created_at timestamptz default now());
grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;grant usage on schema private to authenticated;
`)
for(const p of ['20261022060908_console_foundation.sql','20261023090000_console_staff_management.sql','20261023120000_stage_one_workflows.sql','20261024000200_stage_one_rpc_invoker_permissions.sql'])await db.exec(fs.readFileSync('supabase/migrations/'+p,'utf8'))
for(const file of ['01_stage_one_delivery.sql','02_stage_one_delivery.sql','03_stage_one_delivery.sql'])await db.exec(fs.readFileSync('supabase/proposals/'+file,'utf8'))
await db.exec('create table if not exists private.member_profiles(user_id uuid primary key,display_name text)')
// Validate each new Console marketing migration in a real isolated PostgreSQL runtime.
for(const file of ['20261113081500_console_contact_preferences_and_audiences.sql','20261113090000_console_marketing_mail_queue.sql','20261113114000_console_selected_recipient_validation.sql','20261113095500_console_selected_recipient_validation.sql','20261113150000_console_correct_personalized_names_and_legacy_routes.sql']){
 await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'))
}
console.log('All migration statements compile in isolated PostgreSQL.')
const u='11111111-1111-4111-8111-111111111111',co='22222222-2222-4222-8222-222222222222',factor='33333333-3333-4333-8333-333333333333',sid='44444444-4444-4444-8444-444444444444'
await db.exec(`insert into auth.users(id,email,email_confirmed_at)values('${u}','staff@example.invalid',now());insert into public.companies(id,name)values('${co}','Fixture company');insert into auth.mfa_factors(id,user_id,status)values('${factor}','${u}','verified');insert into auth.sessions(id,user_id,factor_id,created_at)values('${sid}','${u}','${factor}',now());insert into public.staff_members(user_id,full_name,role)values('${u}','Alex Owner','owner');select set_config('request.jwt.claims','{"sub":"${u}","aal":"aal2","session_id":"${sid}"}',false);`)
async function rpc(action,payload={}){await db.exec('set role authenticated');try{return (await db.query('select public.console_dispatch($1,$2) as result',[action,payload])).rows[0].result}finally{await db.exec('reset role')}}
function assert(v,msg){if(!v)throw Error(msg)}
// All customer accounts below are synthetic, held only in this local database.
await db.exec(`insert into auth.users(id,email,email_confirmed_at) select gen_random_uuid(),'test'||n||'@example.invalid',now() from generate_series(1,1000)n;insert into public.profiles(id,company_id,full_name,email,role,active)select id,'${co}','Person '||row_number()over(),email,'employee',true from auth.users where id<>'${u}';`)
// Selected-recipient and consent tests use synthetic people; the entire database is in memory.
const chosen=(await db.query("select id from public.profiles limit 1")).rows[0].id;
let selection=await rpc('people',{query:'Person'});
assert(selection.ok&&Array.isArray(selection.data),'Owner can load recipient directory');
assert(selection.data.length>0,'Recipient directory is populated');
const fixtureId=selection.data[0].id
await db.query('insert into private.member_profiles(user_id,display_name) values($1,$2)',[fixtureId,'Alison Fixture'])
const displayPeople=await rpc('people',{query:'Alison'})
assert(displayPeople.ok&&displayPeople.data.some(person=>person.id===fixtureId&&person.full_name==='Alison Fixture'),'Recipient search uses the current display name')

const fixtureRecipients=(await db.query('select id from public.profiles order by id limit 2')).rows.map(r=>r.id);
const realFormDraft={id:crypto.randomUUID(),title:'Testing messages to user',body:'Testing messages to users',message_type:'announcement',audience:'selected',audience_value:fixtureRecipients.join(','),link:'/app/my-day',expires_at:'',status:'draft',revision:1,email_enabled:true,ticket_id:null};
const selectedRegex='^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(,[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}){0,99}$';
const realFormSave=await rpc('save',realFormDraft);
assert(realFormSave.ok,'Full selected-audience draft should save: '+JSON.stringify(realFormSave));
assert((await db.query('select count(*)::int total from private.console_user_notifications where source_id=$1',[realFormDraft.id])).rows[0].total===0,'Saving a draft does not notify customers');
assert((await db.query('select count(*)::int total from private.console_marketing_email_queue where broadcast_id=$1',[realFormDraft.id])).rows[0].total===0,'Saving a draft does not enqueue marketing mail');
const visibleName=(await db.query("select first_name from private.console_audience('person',$1)",[fixtureId])).rows[0].first_name
assert(visibleName==='Alison','Delivery uses Alison from the displayed name rather than stale profile name')
const selectedId=crypto.randomUUID();
let selectedSave=await rpc('save',{id:selectedId,title:'Hello {first_name}',body:'Test update',audience:'selected',audience_value:chosen,message_type:'product_update',link:'/app/my-day',email_enabled:true});
assert(selectedSave.ok,'Save selected audience');
const history=await rpc('list');assert(history.ok&&Array.isArray(history.data),'Message history must load without SQLSTATE 42702 (ambiguous created_at)');
assert(history.data.some(row=>row.id===selectedId),'Newly saved broadcast appears in history');
let selectedPreview=await rpc('preview',{id:selectedId});
assert(selectedPreview.ok&&selectedPreview.data.count===1,'Selected recipient count');
assert(selectedPreview.data.email_count===0,'Unknown email consent must never be treated as opt in');
const id=crypto.randomUUID();const draft={id,title:'Hello {first_name}',body:'News for {company_name}',audience:'everyone',message_type:'product_update',link:'/app/my-day'}
let r=await rpc('save',draft);assert(r.ok,'save '+JSON.stringify(r));r=await rpc('preview',{id});assert(r.data.count===1000,'Audience count');const confirmation=r.data;r=await rpc('send',{id,...confirmation});assert(r.ok,'send '+JSON.stringify(r));await rpc('send',{id,...confirmation});for(let i=0;i<7;i++)await db.exec('select private.console_deliver_broadcasts()');
const count=await db.query("select count(*)::int n,count(distinct recipient_id)::int recipients from private.console_user_notifications where source_id=$1",[id]);assert(count.rows[0].n===1000&&count.rows[0].recipients===1000,'Exactly one notification per person');
const filled=await db.query('select body,title from private.console_user_notifications where source_id=$1 limit 1',[id]);assert(!filled.rows[0].title.includes('{')&&filled.rows[0].body==='News for Fixture company','Personalisation');
await db.exec(`update public.staff_members set role='growth' where user_id='${u}'`);r=await rpc('send',{id,...confirmation});assert(!r.ok&&r.code==='access_denied','Growth cannot send');
await db.exec(`update public.staff_members set role='owner' where user_id='${u}';select set_config('request.jwt.claims','{"sub":"${u}","aal":"aal1","session_id":"${sid}"}',false)`);r=await rpc('list');assert(r.code==='mfa_required','MFA required');
console.log('1000 recipients, batched delivery, duplicate send prevention, personalisation, Growth denial and MFA checks passed.')
await db.exec(`select set_config('request.jwt.claims','{"sub":"${u}","aal":"aal2","session_id":"${sid}"}',false)`)
const scheduled=crypto.randomUUID();await rpc('save',{...draft,id:scheduled});const c=(await rpc('preview',{id:scheduled})).data;await rpc('send',{id:scheduled,...c,scheduled_at:new Date(Date.now()+3600000).toISOString()});await db.exec('select private.console_deliver_broadcasts()');assert((await db.query('select count(*)::int n from private.console_user_notifications where source_id=$1',[scheduled])).rows[0].n===0,'Future send must wait');
const person=(await db.query("select id from public.profiles limit 1")).rows[0].id,ticket=crypto.randomUUID(),request=crypto.randomUUID();await db.query("insert into public.console_support_tickets(id,company_id,customer_user_id,customer_name,customer_email,subject)values($1,$2,$3,'Person','person@example.invalid','Fixture support')",[ticket,co,person]);
async function support(action,payload){await db.exec('set role authenticated');try{return(await db.query('select public.console_support_actions($1,$2) result',[action,payload])).rows[0].result}finally{await db.exec('reset role')}}
r=await support('support_reply',{ticket_id:ticket,body:'Fixture reply',request_id:request});assert(r.ok,'Support reply '+JSON.stringify(r));r=await support('support_reply',{ticket_id:ticket,body:'Fixture reply',request_id:request});assert(r.ok,'Reply retry');assert((await db.query('select count(*)::int n from public.console_ticket_messages where ticket_id=$1',[ticket])).rows[0].n===1,'Reply idempotency');assert((await db.query('select count(*)::int n from private.console_mail_queue where ticket_id=$1',[ticket])).rows[0].n===1,'Mail outbox once');
await db.exec(`update public.staff_members set role='finance' where user_id='${u}'`);r=await support('support_detail',{ticket_id:ticket});assert(r.code==='access_denied','Finance ticket denial');
console.log('Scheduled delivery waits, Support retry creates one reply and one email job, and Finance cannot read tickets.')
let today=(await db.query('select public.console_today() result')).rows[0].result;assert(today.ok&&!Object.hasOwn(today.data,'tickets_waiting')&&!Object.hasOwn(today.data,'active_companies'),'Finance Today projection');await db.exec(`update public.staff_members set role='support' where user_id='${u}'`);today=(await db.query('select public.console_today() result')).rows[0].result;assert(today.ok&&!Object.hasOwn(today.data,'monthly_billing')&&!Object.hasOwn(today.data,'active_companies'),'Support Today projection');console.log('Today tiles respect page-level finance, Support and company-health permissions.');
const growthUser=crypto.randomUUID(),growthDraft=crypto.randomUUID();await db.query("insert into auth.users(id,email,email_confirmed_at)values($1,'growth@example.invalid',now())",[growthUser]);await db.query("insert into public.staff_members(user_id,full_name,role)values($1,'Growth writer','growth')",[growthUser]);await db.query("insert into public.console_broadcasts(id,title,body,audience,audience_value,created_by)values($1,'Growth draft','Owner approved','person',$2,$3)",[growthDraft,person,growthUser]);await db.exec(`update public.staff_members set role='owner' where user_id='${u}'`);const growthCount=(await rpc('preview',{id:growthDraft})).data;r=await rpc('send',{id:growthDraft,...growthCount});assert(r.ok,'Owner confirms Growth draft');assert((await db.query('select count(*)::int n from private.console_user_notifications where source_id=$1',[growthDraft])).rows[0].n===1,'Delivery checks confirming Owner, not draft author');console.log('Owner-confirmed Growth drafts deliver using the confirming sender permissions.');
// Historical notifications: repair unread token text without changing read receipts
// or delivering extra notifications. This fixture remains isolated in PGlite.
const oldRow=(await db.query("select id,recipient_id,company_id from private.console_user_notifications where source_id=$1 limit 1",[id])).rows[0]
await db.query("update private.console_user_notifications set title=$1,body=$2 where id=$3",["Hello {first_name}","An update for {company_name}",oldRow.id])
const beforeMigration=(await db.query("select count(*)::int n from private.console_user_notifications")).rows[0].n
await db.exec(fs.readFileSync('supabase/migrations/20261113151500_console_repersonalize_unread_announcements.sql','utf8'))
const repaired=(await db.query("select title,body,read_at from private.console_user_notifications where id=$1",[oldRow.id])).rows[0]
assert(!repaired.title.includes('{first_name}')&&!repaired.body.includes('{company_name}'),'Unread announcement placeholders repaired')
assert((await db.query("select count(*)::int n from private.console_user_notifications")).rows[0].n===beforeMigration,'No historical notifications resent')
console.log('Unread historic announcement personalisation migration preserves delivery counts.')
await db.exec(fs.readFileSync('supabase/migrations/20261216093000_console_support_spam_archive.sql','utf8'))
async function triage(action,payload={}){await db.exec('set role authenticated');try{return(await db.query('select public.console_support_triage($1,$2) result',[action,payload])).rows[0].result}finally{await db.exec('reset role')}}
let triaged=await triage('list')
assert(triaged.ok&&triaged.data.some(row=>row.id===ticket),'Support triage list includes the ticket and spam/archive fields')
triaged=await triage('spam',{ticket_id:ticket})
assert(triaged.ok&&triaged.data.spam_at&&!triaged.data.archived_at,'Ticket moves into Spam without changing conversation history')
triaged=await triage('archive',{ticket_id:ticket})
assert(triaged.ok&&triaged.data.spam_at&&triaged.data.archived_at,'Spam ticket can be archived separately')
triaged=await triage('restore',{ticket_id:ticket})
assert(triaged.ok&&!triaged.data.spam_at&&!triaged.data.archived_at,'Restore returns the ticket to regular queues')
await db.query("update public.staff_members set role='finance' where user_id=$1",[u])
triaged=await triage('spam',{ticket_id:ticket})
assert(triaged.code==='access_denied','Finance cannot change support triage state')
console.log('Support Spam, archive, restore and role restrictions passed.')
await db.close()
