import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const db = new PGlite()
try {
 await db.exec(`create role authenticated; create role anon;
 create schema auth; create schema private; create schema storage;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz,banned_until timestamptz);
 create table auth.mfa_factors(id uuid primary key,user_id uuid,status text);
 create table auth.sessions(id uuid primary key,user_id uuid,factor_id uuid,created_at timestamptz,not_after timestamptz);
 create table public.staff_members(user_id uuid primary key,role text,active boolean);
 create table public.staff_console_sessions(session_id uuid primary key,user_id uuid,last_activity_at timestamptz,revoked boolean);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage,private,auth to authenticated;
 grant select,insert,delete on storage.objects to authenticated;
 `)
 // Use the same verified identity helper as the production foundation, not a mocked authorization result.
 const foundation=readFileSync('supabase/migrations/20261022060908_console_foundation.sql','utf8')
 const start=foundation.indexOf('create function private.console_identity()')
 const end=foundation.indexOf('revoke all on function private.console_identity()',start)
 assert(start>=0&&end>start)
 await db.exec(foundation.slice(start,end))
 const migration=readdirSync('supabase/migrations').find(p=>p.endsWith('_console_finance_storage_session_gate.sql'))
 assert(migration)
 await db.exec(readFileSync('supabase/migrations/'+migration,'utf8'))
 await db.exec(`revoke all on function private.console_identity() from public,anon,authenticated;
 revoke all on function private.console_finance_allowed() from public,anon;
 grant execute on function private.console_finance_allowed() to authenticated;
 create policy receipt_read on storage.objects for select to authenticated using(bucket_id='finance-receipts' and private.console_finance_allowed());
 create policy receipt_insert on storage.objects for insert to authenticated with check(bucket_id='finance-receipts' and private.console_finance_allowed() and split_part(name,'/',1)=auth.uid()::text);
 create policy receipt_delete on storage.objects for delete to authenticated using(bucket_id='finance-receipts' and private.console_finance_allowed() and split_part(name,'/',1)=auth.uid()::text);
 insert into auth.users values('11111111-1111-4111-8111-111111111111',now(),null);
 insert into auth.mfa_factors values('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','verified');
 insert into auth.sessions values('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',now(),null);
 insert into public.staff_members values('11111111-1111-4111-8111-111111111111','finance',true);
 insert into public.staff_console_sessions values('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',now(),false);
 insert into storage.objects values('finance-receipts','11111111-1111-4111-8111-111111111111/fixture.pdf');
 `)
 const uid='11111111-1111-4111-8111-111111111111',sid='33333333-3333-4333-8333-333333333333'
 const claims=async(override={})=>db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:uid,session_id:sid,aal:'aal2',...override})])
 const asUser=async(fn)=>{await db.exec('set role authenticated');try{return await fn()}finally{await db.exec('reset role')}}
 const check=async(expected,label)=>{
  const result=await asUser(()=>db.query('select private.console_finance_allowed() allowed, (select count(*)::int from storage.objects) visible'))
  assert.equal(result.rows[0].allowed,expected,label)
  assert.equal(result.rows[0].visible,expected?1:0,label+' receipt visibility')
  console.log('PASS '+label)
 }
 await claims();await check(true,'active Finance session')
 await db.exec("update public.staff_members set role='owner'");await check(true,'active Owner session')
 await asUser(async()=>{await db.query("insert into storage.objects values('finance-receipts',$1)",[uid+'/new.pdf']);await db.query("delete from storage.objects where name=$1",[uid+'/new.pdf'])})
 console.log('PASS permitted receipt upload and delete')
 await db.exec("update public.staff_members set role='support'");await check(false,'Support denied')
 await db.exec("update public.staff_members set role='finance',active=false");await check(false,'inactive staff denied')
 await db.exec("update public.staff_members set active=true")
 await claims({aal:'aal1'});await check(false,'MFA required')
 await claims({session_id:'invalid'});await check(false,'invalid session denied')
 await claims();await db.exec("update public.staff_console_sessions set revoked=true");await check(false,'revoked Console session denied')
 await db.exec("update public.staff_console_sessions set revoked=false,last_activity_at=now()-interval '2 hours'");await check(false,'two-hour idle expiry')
 await asUser(async()=>{await assert.rejects(db.query("insert into storage.objects values('finance-receipts',$1)",[uid+'/denied.pdf']));const result=await db.query('delete from storage.objects returning name');assert.equal(result.rows.length,0)})
 console.log('PASS expired session cannot upload or delete')
 await db.exec("update public.staff_console_sessions set last_activity_at=now();update auth.sessions set not_after=now()-interval '1 second'");await check(false,'expired Auth session denied')
 await db.exec("update auth.sessions set not_after=null;update auth.mfa_factors set status='unverified'");await check(false,'unverified MFA factor denied')
 await db.exec("update auth.mfa_factors set status='verified';update auth.users set banned_until=now()+interval '1 day'");await check(false,'banned staff denied')
 await db.exec("update auth.users set banned_until=null;delete from public.staff_console_sessions");await check(false,'missing Console session denied')
 console.log('Finance storage security regression passed in isolated PostgreSQL.')
} finally {await db.close()}
