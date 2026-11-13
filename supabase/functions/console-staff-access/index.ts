import {createClient} from '@supabase/supabase-js'
import {extendTrial} from './trial.ts'
const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!
const origins=new Set(['https://admin.vimbre.com','http://localhost:5173','http://127.0.0.1:5173'])
const opts={auth:{persistSession:false,autoRefreshToken:false}}
const digest=async(value:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,'0')).join('')
// Unlike the browser hint, this check also protects direct Console invitation
// requests. HIBP receives only the first 5 SHA-1 characters (k-anonymity).
const breached=async(password:string)=>{
 try {
  const data=new Uint8Array(await crypto.subtle.digest('SHA-1',new TextEncoder().encode(password)))
  const hash=[...data].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()
  const response=await fetch('https://api.pwnedpasswords.com/range/'+hash.slice(0,5),
   {headers:{'Add-Padding':'true'},signal:AbortSignal.timeout(8000),redirect:'error'})
  if(!response.ok)return false
  return (await response.text()).split(/\r?\n/).some(
   line=>line.slice(0,35).toUpperCase()===hash.slice(5)&&line[35]===':'&&Number(line.slice(36))>0
  )
 } catch { return false } // Fail open when the third-party service is down.
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get('origin'),headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':origin&&origins.has(origin)?origin:'https://admin.vimbre.com','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version'}
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers})
 if(origin&&!origins.has(origin))return reply(403,{ok:false,code:'access_denied'})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return reply(405,{ok:false,code:'invalid_input'})
 try{
  const text=await req.text();if(text.length>8000)return reply(413,{ok:false,code:'invalid_input'})
  const body=JSON.parse(text),admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,opts)
  const service=async(action:string,payload:Record<string,unknown>)=>{const {data,error}=await admin.rpc('console_staff_service',{p_action:action,p_payload:payload});if(error)throw Error('Service unavailable');return data}
  const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  const caller=createClient(url,anon,{...opts,global:{headers:{Authorization:token?`Bearer ${token}`:''}}})
  const call=async(action:string,payload:Record<string,unknown>)=>{const {data,error}=await caller.rpc('console_staff_access',{p_action:action,p_payload:payload});if(error)throw Error('Access denied');return data}
  if(body.action==='accept'){
   if(typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token)||typeof body.password!=='string'||body.password.length<12||body.password.length>128)return reply(400,{ok:false,code:'invalid_input'})
   const hash=await digest(body.token),invite=await service('lookup',{hash});if(!invite)return reply(400,{ok:false,code:'invitation_unavailable'})
   if(await breached(body.password))return reply(400,{ok:false,code:'password_exposed'})
   // Auth app metadata is server controlled. The trigger consumes this invitation atomically.
   const {data:created,error}=await admin.auth.admin.createUser({email:invite.email,password:body.password,email_confirm:true,app_metadata:{console_invite_hash:hash}})
   if(error)return reply(400,{ok:false,code:['email_exists','user_already_exists'].includes(error.code||'')?'existing_account':'registration_failed'})
   if(created.user)await admin.auth.admin.updateUserById(created.user.id,{app_metadata:{console_invite_hash:null}})
   return reply(200,{ok:true})
  }
  if(!token)return reply(401,{ok:false,code:'sign_in'})
  const {data:identity,error}=await caller.auth.getUser(token);if(error||!identity.user?.email_confirmed_at)return reply(401,{ok:false,code:'sign_in'})
  if(body.action==='accept_existing'){
   if(typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return reply(400,{ok:false,code:'invalid_input'})
   const data=await call('accept_existing',{hash:await digest(body.token)});return reply(data?.ok?200:400,data)
  }
  if(body.action==='invite'){
   const key=Deno.env.get('BREVO_TRANSACTIONAL_KEY'),sender=Deno.env.get('VIMBRE_REMINDER_SENDER');if(!key||!sender)return reply(503,{ok:false,code:'email_unavailable'})
   const secret=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('')
   const data=await call('invite',{email:body.email,full_name:body.full_name,role:body.role,request_id:body.request_id,hash:await digest(secret)});if(!data?.ok)return reply(400,data)
   let accepted=false
   try{accepted=(await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'Content-Type':'application/json','api-key':key},body:JSON.stringify({sender:{email:sender,name:'Vimbre'},to:[{email:data.data.email,name:data.data.full_name}],subject:'Your invitation to Vimbre Console',textContent:'You have been invited to Vimbre Console. Set up your staff account using this link within 48 hours:\n\nhttps://admin.vimbre.com/accept-invitation#token='+secret+'\n\nAn authenticator app is required before you can open the Console.',headers:{idempotencyKey:data.data.id}}),signal:AbortSignal.timeout(15000),redirect:'error'})).ok}catch{/* Keep ambiguous sends for Owner review. */}
   await service('delivery',{id:data.data.id,status:accepted?'accepted':'failed'})
   return reply(accepted?200:502,{ok:accepted,code:accepted?undefined:'email_failed'})
  }
  if(body.action==='extend_trial'){
   const result=await extendTrial(body,{key:Deno.env.get('STRIPE_LIVE_SECRET_KEY'),now:Date.now,fetch,authorize:async id=>caller.rpc('console_account_actions',{p_action:'extend_trial',p_payload:{id}})})
   return reply(result.status,result.data)
  }
  if(body.action==='reset_password'||body.action==='resend_invitation'){
   const key=Deno.env.get('BREVO_TRANSACTIONAL_KEY'),sender=Deno.env.get('VIMBRE_REMINDER_SENDER');if(!key||!sender)return reply(503,{ok:false,code:'email_unavailable'})
   const {data,error}=await caller.rpc('console_account_actions',{p_action:body.action,p_payload:{id:body.id}});if(error||!data?.ok)return reply(400,data||{ok:false,code:'access_denied'})
   const context=data.data
   const generated=body.action==='reset_password'?await admin.auth.admin.generateLink({type:'recovery',email:context.email,options:{redirectTo:'https://vimbre.com/auth/callback?flow=recovery'}}):await admin.auth.admin.generateLink({type:'magiclink',email:context.email,options:{redirectTo:'https://vimbre.com/auth/callback',data:{invitation_id:context.invitation_id}}})
   if(generated.error||!generated.data.properties?.action_link)return reply(502,{ok:false,code:'email_failed'})
   const subject=body.action==='reset_password'?'Reset your Vimbre password':'Your invitation to Vimbre'
   const response=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'Content-Type':'application/json','api-key':key},body:JSON.stringify({sender:{email:sender,name:'Vimbre'},to:[{email:context.email}],subject,textContent:(body.action==='reset_password'?'Use this link to reset your Vimbre password:':'You have been invited to Vimbre. Open this link to review your invitation:')+'\n\n'+generated.data.properties.action_link+'\n\nIf you did not request this email, you can ignore it.'}),signal:AbortSignal.timeout(15000),redirect:'error'})
   return reply(response.ok?200:502,{ok:response.ok,code:response.ok?undefined:'email_failed'})
  }
  if(body.action==='reset_mfa'){
   const data=await call('reset_mfa',{user_id:body.user_id});if(!data?.ok)return reply(400,data)
   try {
    const {data:factors,error:listError}=await admin.auth.admin.mfa.listFactors({userId:data.data.user_id})
    if(listError||!factors)throw Error('Reset failed')
    for(const factor of factors.factors){
     const {error}=await admin.auth.admin.mfa.deleteFactor({userId:data.data.user_id,id:factor.id})
     if(error)throw Error('Reset failed')
    }
    const result=await service('reset_finish',{id:data.data.reset_id})
    if(!result?.ok)throw Error('Reset not completed')
    return reply(200,{ok:true})
   } catch {
    // Never leave a member suspended solely because Supabase Auth failed.
    // The DB guard accepts only a pending reset created by an authenticated Owner.
    const restored=await service('reset_abort',{id:data.data.reset_id}).catch(()=>null)
    return reply(503,{ok:false,code:restored?.ok?'reset_failed':'reset_needs_owner_review'})
   }
  }
  return reply(400,{ok:false,code:'invalid_input'})
 }catch{return reply(400,{ok:false,code:'request_failed'})}
})
