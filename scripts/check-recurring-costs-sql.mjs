import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
const db=new PGlite()
await db.exec("\ncreate role anon;create role authenticated;create role service_role;create role console_backend;\ncreate schema auth;create schema private;\ncreate function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;\ncreate function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;\ngrant usage on schema auth,private to authenticated;grant execute on function auth.jwt(),auth.uid() to authenticated;\ncreate table public.staff_members(user_id uuid primary key,role text,active boolean default true);\ncreate table public.staff_activity_log(staff_user_id uuid,action text,outcome text,target_type text,target_id uuid);\ncreate table private.console_expenses(id uuid primary key default gen_random_uuid(),description text not null,vendor text,category text,notes text,amount_minor bigint,currency text,incurred_on date,due_on date,status text,paid_on date,payment_reference text,receipt_path text,created_by uuid,updated_by uuid,created_at timestamptz default now(),updated_at timestamptz default now());\ncreate function private.console_request(text,text,integer) returns jsonb language sql as $$select '{\"ok\":true}'::jsonb$$;\ngrant execute on function private.console_request(text,text,integer) to authenticated;\ninsert into public.staff_members values('11111111-1111-4111-8111-111111111111','owner',true);\ninsert into private.console_expenses(id,description,vendor,category,amount_minor,currency,incurred_on,status,paid_on,created_by,updated_by)\nvalues('22222222-2222-4222-8222-222222222222','Ai agent subscription','Chat Gpt','operations',3200000,'NGN',current_date - 1,'paid',current_date - 1,'11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111');\nselect set_config('request.jwt.claims','{\"sub\":\"11111111-1111-4111-8111-111111111111\",\"role\":\"authenticated\"}',false);\n")
await db.exec(fs.readFileSync('supabase/migrations/20261113120000_console_recurring_expenses.sql','utf8'))
async function rpc(action,payload={}){await db.exec('set role authenticated');try{return (await db.query('select public.console_recurring_expense_actions($1,$2) as r',[action,payload])).rows[0].r}finally{await db.exec('reset role')}}
function assert(ok,msg){if(!ok)throw Error(msg)}
const sourceId='22222222-2222-4222-8222-222222222222'
let r=await rpc('create_from_expense',{expense_id:sourceId})
assert(r.ok,'Create monthly recurring cost: '+JSON.stringify(r))
const id=r.data.id
const expectedDue=(await db.query("select ((current_date - 1) + interval '1 month')::date::text as due")).rows[0].due
assert(r.data.next_due_on===expectedDue,'Next due follows the original purchase date')
assert((await db.query('select count(*)::int n from private.console_expenses')).rows[0].n===1,'Creating plan never invents expenses')
r=await rpc('create_from_expense',{expense_id:sourceId})
assert(!r.ok&&r.code==='conflict','Cannot create duplicate schedules')
r=await rpc('list')
assert(r.ok&&r.data.length===1,'Recurring list works')
r=await rpc('pause',{id})
assert(r.ok&&!r.data.active,'Pause works')
r=await rpc('record_payment',{id})
assert(!r.ok,'Paused plans cannot be marked as paid')
r=await rpc('resume',{id})
assert(r.ok&&r.data.active,'Resume works')
r=await rpc('record_payment',{id,payment_reference:'too early'})
assert(!r.ok&&r.code==='not_due','Cannot record future renewal as paid too early')
await db.query("update private.console_recurring_expenses set next_due_on=current_date where id=$1",[id])
r=await rpc('record_payment',{id,payment_reference:'fixture-only'})
assert(r.ok&&r.data.next_due_on>(await db.query('select current_date::text as today')).rows[0].today,'Paid renewal advances one month')
assert((await db.query('select count(*)::int n from private.console_expenses')).rows[0].n===2,'Exactly one paid renewal created')
assert((await db.query("select count(*)::int n from private.console_recurring_expense_payments")).rows[0].n===1,'Renewal linked to plan')
await db.exec("update public.staff_members set role='growth' where user_id='11111111-1111-4111-8111-111111111111'")
r=await rpc('list')
assert(!r.ok&&r.code==='access_denied','Non-finance staff denied')
console.log('Recurring expenses: creation, safety, renewal, due dates, and role checks pass')
await db.close()
