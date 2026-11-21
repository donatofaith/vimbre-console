import {createClient}from '@supabase/supabase-js'
import {digestHandler,digestText}from './worker.ts'
import {digestHtml} from './digest-email.ts'
const key=Deno.env.get('BREVO_TRANSACTIONAL_KEY'),sender=Deno.env.get('VIMBRE_REMINDER_SENDER')
const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
Deno.serve(digestHandler({configured:Boolean(key&&sender),async rpc(payload){const {data,error}=await admin.rpc('console_digest_service',payload);if(error)throw Error('Denied');return data},send(batch){return fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'Content-Type':'application/json','api-key':key!},body:JSON.stringify({sender:{email:sender,name:'Vimbre Console'},to:[{email:batch.email}],subject:'Vimbre Console · '+batch.day,textContent:digestText(batch),htmlContent:digestHtml(batch),headers:{idempotencyKey:batch.id}}),signal:AbortSignal.timeout(15000),redirect:'error'})}}))
