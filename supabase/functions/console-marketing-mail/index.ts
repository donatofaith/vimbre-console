import {createClient} from '@supabase/supabase-js'

type Mail={id:string;lease:string;email:string;first_name:string;company_name:string;title:string;body:string;link:string;unsubscribe_token:string}
const url=Deno.env.get('SUPABASE_URL')||''
const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||''
const key=Deno.env.get('BREVO_TRANSACTIONAL_KEY')||''
const sender=Deno.env.get('VIMBRE_REMINDER_SENDER')||''
const dispatchToken=Deno.env.get('MYDAY_DISPATCH_TOKEN')||''
const service=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
const html=(message:string)=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Email preferences · Vimbre</title></head><body style="font:16px/1.6 system-ui,sans-serif;max-width:35rem;margin:7vh auto;padding:20px;color:#18324b"><h1>Email preferences</h1><p>'+message+'</p><p><a href="https://vimbre.com">Return to Vimbre</a></p></body></html>'
const security={'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}
const valid=(value:string|null)=>Boolean(value&&/^[a-f0-9]{64}$/.test(value))
const first=(value:string)=>value.trim().split(/\s+/)[0]||'there'
function response(content:string,status=200){return new Response(content,{status,headers:security})}
async function unsubscribe(req:Request,token:string){
 if(req.method==='GET'){
  return response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe · Vimbre</title></head><body style="font:16px/1.6 system-ui,sans-serif;max-width:35rem;margin:7vh auto;padding:20px;color:#18324b"><h1>Unsubscribe from Vimbre emails</h1><p>Stop receiving marketing and product update emails. Important service messages will still be sent when required.</p><form method="POST"><button type="submit" style="padding:12px 22px;border:0;border-radius:8px;background:#1958ac;color:white;font:inherit;cursor:pointer">Unsubscribe</button></form></body></html>')
 }
 if(req.method!=='POST')return response('Method not allowed',405)
 const {error}=await service.rpc('console_unsubscribe',{p_token:token})
 if(error)return response(html('We could not save your preference. Please try again.'),503)
 return response(html('You are unsubscribed from Vimbre marketing emails.'))
}
async function hash(token:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')}
async function call(action:'claim'|'finish',digest:string,id?:string,lease?:string,status?:'accepted'|'failed'){
 const {data,error}=await service.rpc('console_marketing_mail_service',{p_action:action,p_hash:digest,p_id:id??null,p_lease:lease??null,p_status:status??null})
 if(error)throw Error('Mail service unavailable')
 return data
}
Deno.serve(async req=>{
 const reqUrl=new URL(req.url),token=reqUrl.searchParams.get('unsubscribe')
 if(token!==null){
  if(!valid(token))return response(html('This unsubscribe link is invalid.'),400)
  try{return await unsubscribe(req,token!)}catch{return response(html('We could not update your preference. Please try again.'),503)}
 }
 if(req.method!=='POST')return new Response(null,{status:405})
 const presented=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')?.[1]
 if(!presented||!dispatchToken||presented!==dispatchToken)return new Response(null,{status:401})
 if(!key||!sender||!secret)return new Response(null,{status:503})
 const digest=await hash(presented)
 try{
  for(let n=0;n<10;n++){
   const m=await call('claim',digest) as Mail|null
   if(!m)break
   const unsubscribeUrl='https://'+reqUrl.host+reqUrl.pathname+'?unsubscribe='+m.unsubscribe_token
   const content='Hello '+first(m.first_name)+',\n\n'+m.body+'\n\nView in Vimbre: https://vimbre.com'+m.link+'\n\nUnsubscribe from Vimbre marketing emails: '+unsubscribeUrl
   let accepted=false
   try{
    const result=await fetch('https://api.brevo.com/v3/smtp/email',{
     method:'POST',headers:{'Content-Type':'application/json','api-key':key},
     body:JSON.stringify({
       sender:{email:sender,name:'Vimbre'},to:[{email:m.email}],
       subject:m.title,textContent:content,
       headers:{idempotencyKey:m.id}
     }),signal:AbortSignal.timeout(15000),redirect:'error'
    })
    accepted=result.ok
   }catch{/* Unknown delivery outcome: do not automatically resend. */}
   await call('finish',digest,m.id,m.lease,accepted?'accepted':'failed')
  }
  return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}})
 }catch{return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})}
})
