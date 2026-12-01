import assert from 'node:assert/strict'
import fs from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
const db=new PGlite()
try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth; create schema private; create schema storage;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz,banned_until timestamptz);
 create table auth.mfa_factors(id uuid primary key,user_id uuid,status text);
 create table auth.sessions(id uuid primary key,user_id uuid,factor_id uuid,created_at timestamptz,not_after timestamptz);
 create table public.staff_members(user_id uuid primary key,role text,active boolean,removed_at timestamptz);
 create table public.staff_console_sessions(session_id uuid primary key,user_id uuid,last_activity_at timestamptz,revoked boolean);
 create table private.oauth_signup_pending(id int);
 create table private.console_contact_preferences(id int);
 create table private.console_marketing_email_queue(id int);
 create table storage.objects(id int primary key,bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema auth,private,storage to authenticated,anon;
 grant select,insert,delete on storage.objects to authenticated;
 -- Same identity validation as the production Console foundation.
 create function private.console_identity() returns jsonb language plpgsql security definer set search_path='' as $$
 declare uid uuid:=auth.uid();sid uuid;valid boolean:=false;recent boolean:=false;
 begin
 begin sid:=(auth.jwt()->>'session_id')::uuid;exception when invalid_text_representation then sid:=null;end;
 select exists(select 1 from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now()) and f.status='verified'),exists(select 1 from auth.sessions where id=sid and user_id=uid and created_at>now()-interval '5 minutes') into valid,recent;
 return jsonb_build_object('user_id',uid,'session_id',sid,'aal',auth.jwt()->>'aal','valid',valid,'recent',recent,'confirmed',exists(select 1 from auth.users where id=uid and email_confirmed_at is not null and (banned_until is null or banned_until<now())));
 end $$;
 revoke all on function private.console_identity() from public,anon,authenticated,service_role;
 `)
 await db.exec(fs.readFileSync('supabase/proposals/security_session_storage_rls.sql','utf8'))
 const user='11111111-1111-4111-8111-111111111111',sid='22222222-2222-4222-8222-222222222222',factor='33333333-3333-4333-8333-333333333333'
 await db.exec(`
 create policy receipt_read on storage.objects for select to authenticated using(bucket_id='finance-receipts' and private.console_finance_allowed());
 create policy receipt_write on storage.objects for insert to authenticated with check(bucket_id='finance-receipts' and private.console_finance_allowed() and split_part(name,'/',1)=auth.uid()::text);
 create policy receipt_delete on storage.objects for delete to authenticated using(bucket_id='finance-receipts' and private.console_finance_allowed() and split_part(name,'/',1)=auth.uid()::text);
 insert into auth.users values('${user}',now(),null);
 insert into auth.mfa_factors values('${factor}','${user}','verified');
 insert into auth.sessions values('${sid}','${user}','${factor}',now(),null);
 insert into public.staff_members values('${user}','owner',true,null);
 insert into public.staff_console_sessions values('${sid}','${user}',now(),false);
 insert into storage.objects values(1,'finance-receipts','${user}/synthetic.pdf');
 `)
 async function claims(aal='aal2',session=sid){await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:user,aal,session_id:session})])}
 async function allowed(){await db.exec('set role authenticated');try{return (await db.query('select private.console_finance_allowed() as allowed, (select count(*)::int from storage.objects) as visible')).rows[0]}finally{await db.exec('reset role')}}
 async function expectAccess(expected,label){assert.deepEqual(await allowed(),{allowed:expected,visible:expected?1:0},label)}
 await claims();await expectAccess(true,'active owner with verified MFA and Console session')
 await db.exec("update public.staff_members set role='finance'");await expectAccess(true,'active finance')
 await db.exec("update public.staff_members set role='growth'");await expectAccess(false,'other staff denied')
 await db.exec("update public.staff_members set role='owner'");await claims('aal1');await expectAccess(false,'AAL1 denied')
 await claims('aal2','invalid');await expectAccess(false,'malformed session denied')
 await claims('aal2','99999999-9999-4999-8999-999999999999');await expectAccess(false,'unknown session denied')
 await claims();await db.exec("update public.staff_console_sessions set revoked=true");await expectAccess(false,'revoked session denied')
 await db.exec("update public.staff_console_sessions set revoked=false,last_activity_at=now()-interval '2 hours'");await expectAccess(false,'two-hour idle boundary denied')
 await db.exec("update public.staff_console_sessions set last_activity_at=now()");await db.exec("update auth.sessions set not_after=now()-interval '1 second'");await expectAccess(false,'expired Auth session denied')
 await db.exec("update auth.sessions set not_after=null; update auth.mfa_factors set status='unverified'");await expectAccess(false,'unverified MFA denied')
 await db.exec("update auth.mfa_factors set status='verified'; update auth.users set banned_until=now()+interval '1 hour'");await expectAccess(false,'banned account denied')
 await db.exec("update auth.users set banned_until=null; update public.staff_members set active=false");await expectAccess(false,'inactive staff denied')
 await db.exec("update public.staff_members set active=true,removed_at=now()");await expectAccess(false,'removed staff denied')
 await db.exec("update public.staff_members set removed_at=null; delete from auth.sessions");await expectAccess(false,'deleted Auth session denied')
 // RLS must deny unprivileged users even if future grants are accidentally added.
 for(const table of ['oauth_signup_pending','console_contact_preferences','console_marketing_email_queue']){
  await db.exec('insert into private.'+table+' values(1); grant select on private.'+table+' to authenticated,anon')
  for(const role of ['authenticated','anon']){
   await db.exec('set role '+role)
   try{assert.equal((await db.query('select count(*)::int n from private.'+table)).rows[0].n,0,table+' protected from '+role)}finally{await db.exec('reset role')}
  }
  assert.equal((await db.query('select count(*)::int n from private.'+table)).rows[0].n,1,'owner routines retain access')
 }
 console.log('Security regression passed: finance session/MFA/revocation/expiry and private table RLS.')
}finally{await db.close()}
