import {PGlite} from '@electric-sql/pglite'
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

import assert from 'node:assert/strict'
await db.exec(fs.readFileSync('supabase/migrations/20261022060908_console_foundation.sql','utf8'))
await db.exec('alter table public.staff_members add column removed_at timestamptz;alter table public.staff_activity_log add column changes jsonb;')
for(const file of ['20261109140000_console_marketing_drafts.sql','20261109141000_console_marketing_releases.sql','20261118110000_console_marketing_independent_releases.sql','20261118120000_console_marketing_section_rollback.sql'])await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'))
const uid=crypto.randomUUID(),sid=crypto.randomUUID(),factor=crypto.randomUUID()
await db.query("insert into auth.users(id,email,email_confirmed_at)values($1,'test@example.invalid',now())",[uid]);await db.query("insert into public.staff_members(user_id,full_name,role)values($1,'Test Owner','owner')",[uid]);await db.query("insert into auth.mfa_factors values($1,$2,'verified')",[factor,uid]);await db.query('insert into auth.sessions(id,user_id,factor_id)values($1,$2,$3)',[sid,uid,factor]);
const claims={sub:uid,session_id:sid,aal:'aal2'};const set=async c=>db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(c)]);await set(claims)
async function rpc(name,args){
 const placeholders=args.map((_,i)=>'$'+(i+1))
 const sql=name==='console_marketing_release_section'
  ? 'select public.'+name+'($1::text,$2::bigint,$3::bigint) result'
  : 'select public.'+name+'('+placeholders.join(',')+') result'
 return (await db.query(sql,args)).rows[0].result
}
await db.exec('set role authenticated');assert.equal((await rpc('console_marketing_draft',['get',null,null])).data.revision,0)
let c={defaults:{description:'First'},snippets:[{id:'tag',enabled:true,name:'Private name',notes:'Internal note',kind:'google',vendorId:'G-TEST'}]}
const a=await rpc('console_marketing_draft',['save',0,c]);assert(a.ok);assert.equal((await rpc('console_marketing_draft',['save',0,c])).code,'conflict')
const pub=await rpc('console_marketing_release',['publish',a.data.revision,0,null]);assert(pub.ok)
let publicConfig=(await db.query('select public.website_marketing_release() c')).rows[0].c;assert.equal(publicConfig.snippets[0].notes,undefined);assert.equal(publicConfig.snippets[0].name,undefined)
const b=await rpc('console_marketing_draft',['save',a.data.revision,{defaults:{description:'Second'},snippets:[]}]);const pub2=await rpc('console_marketing_release',['publish',b.data.revision,pub.data.id,null]);assert(pub2.ok);assert.equal((await rpc('console_marketing_release',['publish',b.data.revision,pub.data.id,null])).code,'conflict');assert((await rpc('console_marketing_release',['rollback',a.data.revision,pub2.data.id,null])).ok);assert.equal((await db.query('select public.website_marketing_release() c')).rows[0].c.defaults.description,'First')
const kill=await rpc('console_marketing_release',['kill',null,pub2.data.id+1,'tag']);assert(kill.ok);assert.equal((await db.query('select public.website_marketing_release() c')).rows[0].c.snippets.length,0);assert.equal((await rpc('console_marketing_draft',['get',null,null])).data.revision,b.data.revision);
await set({...claims,aal:'aal1'});assert.equal((await rpc('console_marketing_draft',['get',null,null])).code,'mfa_required');await set(claims)
await db.exec("reset role;update public.staff_members set role='growth';set role authenticated;");assert.equal((await rpc('console_marketing_draft',['get',null,null])).code,'access_denied')
await db.exec('set role anon');assert.equal((await db.query('select public.website_marketing_release() c')).rows[0].c.defaults.description,'First');await assert.rejects(db.query('select * from private.console_marketing_drafts'))
await db.exec("reset role;update public.staff_members set role='owner';set role authenticated;");
const latestDraft=(await rpc('console_marketing_draft',['get',null,null])).data.revision
const sectionDraft=await rpc('console_marketing_draft',['save',latestDraft,{defaults:{description:'Second'},snippets:[{id:'section-tag',enabled:true,name:'Section tag',notes:'Secret',kind:'google',vendorId:'G-SECTION'}]}])
assert(sectionDraft.ok)
const sectionOne=await rpc('console_marketing_release_section',['Tracking',sectionDraft.data.revision,kill.data.id])
assert(sectionOne.ok)
publicConfig=(await db.query('select public.website_marketing_release() c')).rows[0].c
assert.equal(publicConfig.defaults.description,'First')
assert.equal(publicConfig.snippets[0].id,'section-tag')
assert.equal((await rpc('console_marketing_release_section',['SEO',sectionDraft.data.revision,kill.data.id])).code,'conflict')
const sectionTwo=await rpc('console_marketing_release_section',['SEO',sectionDraft.data.revision,sectionOne.data.id])
assert(sectionTwo.ok)
publicConfig=(await db.query('select public.website_marketing_release() c')).rows[0].c
assert.equal(publicConfig.defaults.description,'Second')
assert.equal(publicConfig.snippets[0].id,'section-tag')
const nextDraft=await rpc('console_marketing_draft',['save',sectionDraft.data.revision,{defaults:{description:'Third'},snippets:[{id:'new-tag',enabled:true,name:'New tag',notes:'Secret',kind:'google',vendorId:'G-NEW'}]}])
assert(nextDraft.ok)
const sectionThree=await rpc('console_marketing_release_section',['Tracking',nextDraft.data.revision,sectionTwo.data.id])
assert(sectionThree.ok)
const sectionRollback=await rpc('console_marketing_release',['rollback',sectionOne.data.revision,sectionThree.data.id,null])
assert(sectionRollback.ok)
publicConfig=(await db.query('select public.website_marketing_release() c')).rows[0].c
assert.equal(publicConfig.defaults.description,'Second')
assert.equal(publicConfig.snippets[0].id,'section-tag')
const history=(await rpc('console_marketing_release',['history',null,null,null])).data
assert.equal(history[0].action,'rollback');assert.equal(history[0].section,'Tracking');assert.equal(history[1].section,'Tracking')
console.log('PASS: draft save, stale conflict, publish, rollback, sanitized public read, MFA, non Owner denial, private table denial, independent section releases, section conflict and history.');await db.close()
+(i+1)).join(',')+') result';return (await db.query(call,args)).rows[0].result}
await db.exec('set role authenticated');assert.equal((await rpc('console_marketing_draft',['get',null,null])).data.revision,0)
let c={defaults:{description:'First'},snippets:[{id:'tag',enabled:true,name:'Private name',notes:'Internal note',kind:'google',vendorId:'G-TEST'}]}
const a=await rpc('console_marketing_draft',['save',0,c]);assert(a.ok);assert.equal((await rpc('console_marketing_draft',['save',0,c])).code,'conflict')
const pub=await rpc('console_marketing_release',['publish',a.data.revision,0,null]);assert(pub.ok)
let publicConfig=(await db.query('select public.website_marketing_release() c')).rows[0].c;assert.equal(publicConfig.snippets[0].notes,undefined);assert.equal(publicConfig.snippets[0].name,undefined)
const b=await rpc('console_marketing_draft',['save',a.data.revision,{defaults:{description:'Second'},snippets:[]}]);const pub2=await rpc('console_marketing_release',['publish',b.data.revision,pub.data.id,null]);assert(pub2.ok);assert.equal((await rpc('console_marketing_release',['publish',b.data.revision,pub.data.id,null])).code,'conflict');assert((await rpc('console_marketing_release',['rollback',a.data.revision,pub2.data.id,null])).ok);assert.equal((await db.query('select public.website_marketing_release() c')).rows[0].c.defaults.description,'First')
const kill=await rpc('console_marketing_release',['kill',null,pub2.data.id+1,'tag']);assert(kill.ok);assert.equal((await db.query('select public.website_marketing_release() c')).rows[0].c.snippets.length,0);assert.equal((await rpc('console_marketing_draft',['get',null,null])).data.revision,b.data.revision);
await set({...claims,aal:'aal1'});assert.equal((await rpc('console_marketing_draft',['get',null,null])).code,'mfa_required');await set(claims)
await db.exec("reset role;update public.staff_members set role='growth';set role authenticated;");assert.equal((await rpc('console_marketing_draft',['get',null,null])).code,'access_denied')
await db.exec('set role anon');assert.equal((await db.query('select public.website_marketing_release() c')).rows[0].c.defaults.description,'First');await assert.rejects(db.query('select * from private.console_marketing_drafts'))
await db.exec("reset role;update public.staff_members set role='owner';set role authenticated;");
const latestDraft=(await rpc('console_marketing_draft',['get',null,null])).data.revision
const sectionDraft=await rpc('console_marketing_draft',['save',latestDraft,{defaults:{description:'Second'},snippets:[{id:'section-tag',enabled:true,name:'Section tag',notes:'Secret',kind:'google',vendorId:'G-SECTION'}]}])
assert(sectionDraft.ok)
const sectionOne=await rpc('console_marketing_release_section',['Tracking',sectionDraft.data.revision,kill.data.id])
assert(sectionOne.ok)
publicConfig=(await db.query('select public.website_marketing_release() c')).rows[0].c
assert.equal(publicConfig.defaults.description,'First')
assert.equal(publicConfig.snippets[0].id,'section-tag')
assert.equal((await rpc('console_marketing_release_section',['SEO',sectionDraft.data.revision,kill.data.id])).code,'conflict')
const sectionTwo=await rpc('console_marketing_release_section',['SEO',sectionDraft.data.revision,sectionOne.data.id])
assert(sectionTwo.ok)
publicConfig=(await db.query('select public.website_marketing_release() c')).rows[0].c
assert.equal(publicConfig.defaults.description,'Second')
assert.equal(publicConfig.snippets[0].id,'section-tag')
const nextDraft=await rpc('console_marketing_draft',['save',sectionDraft.data.revision,{defaults:{description:'Third'},snippets:[{id:'new-tag',enabled:true,name:'New tag',notes:'Secret',kind:'google',vendorId:'G-NEW'}]}])
assert(nextDraft.ok)
const sectionThree=await rpc('console_marketing_release_section',['Tracking',nextDraft.data.revision,sectionTwo.data.id])
assert(sectionThree.ok)
const sectionRollback=await rpc('console_marketing_release',['rollback',sectionOne.data.revision,sectionThree.data.id,null])
assert(sectionRollback.ok)
publicConfig=(await db.query('select public.website_marketing_release() c')).rows[0].c
assert.equal(publicConfig.defaults.description,'Second')
assert.equal(publicConfig.snippets[0].id,'section-tag')
const history=(await rpc('console_marketing_release',['history',null,null,null])).data
assert.equal(history[0].action,'rollback');assert.equal(history[0].section,'Tracking');assert.equal(history[1].section,'Tracking')
console.log('PASS: draft save, stale conflict, publish, rollback, sanitized public read, MFA, non Owner denial, private table denial, independent section releases, section conflict and history.');await db.close()
