import {createClient} from '@supabase/supabase-js'

type DeliveryEvent={event?:string;email?:string;'message-id'?:string;messageId?:string;tags?:unknown;tag?:unknown;reason?:string;ts_event?:number;ts?:number}
type Mail={id:string;lease:string;email:string;first_name:string;company_name:string;title:string;body:string;link:string;unsubscribe_token:string}
const url=Deno.env.get('SUPABASE_URL')||''
const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||''
const key=Deno.env.get('BREVO_TRANSACTIONAL_KEY')||''
const sender=Deno.env.get('VIMBRE_REMINDER_SENDER')||''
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
async function call(action:'claim',digest:string,id?:string,lease?:string,status?:'accepted'|'failed'){
 const {data,error}=await service.rpc('console_marketing_mail_service',{p_action:action,p_hash:digest,p_id:id??null,p_lease:lease??null,p_status:status??null})
 if(error)throw Error('Mail service unavailable')
 return data
}

const eventStatus=(value:string)=>({hardbounce:'hard_bounce',softbounce:'soft_bounce',delivered:'delivered',deferred:'deferred',blocked:'blocked',invalid:'invalid',error:'error',spam:'spam'} as Record<string,string>)[value.toLowerCase().replace(/[^a-z]/g,'')]||''
function queueIdFromTags(value:unknown){
 let tags=value
 if(typeof tags==='string'){try{tags=JSON.parse(tags)}catch{tags=[tags]}}
 if(!Array.isArray(tags))return null
 const found=tags.find(x=>typeof x==='string'&&/^vimbre-q-[0-9a-f-]{36}$/i.test(x))
 return typeof found==='string'?found.slice(9):null
}
async function deliveryWebhook(req:Request){
 const token=req.headers.get('X-Vimbre-Webhook-Token')
 if(!valid(token))return new Response(null,{status:401})
 const raw=await req.text()
 if(raw.length>60000)return new Response(null,{status:413})
 let parsed:unknown
 try{parsed=JSON.parse(raw)}catch{return new Response(null,{status:400})}
 const items=Array.isArray(parsed)?parsed:[parsed]
 if(items.length>100)return new Response(null,{status:413})
 try{
  for(const value of items){
   if(!value||typeof value!=='object')continue
   const e=value as DeliveryEvent
   const status=eventStatus(e.event||'')
   if(!status||typeof e.email!=='string')continue
   const queueId=queueIdFromTags(e.tags??e.tag)
   const messageId=typeof e['message-id']==='string'?e['message-id']:typeof e.messageId==='string'?e.messageId:null
   if(!messageId&&!queueId)continue
   const time=typeof e.ts_event==='number'&&Number.isFinite(e.ts_event)?e.ts_event:typeof e.ts==='number'&&Number.isFinite(e.ts)?e.ts:null
   const {data,error}=await service.rpc('console_brevo_delivery_event',{
    p_token:token,p_queue_id:queueId,p_message_id:messageId,p_email:e.email,
    p_event:status,p_reason:typeof e.reason==='string'?e.reason:null,
    p_event_at:time===null?null:new Date(time*1000).toISOString()
   })
   if(error||(!data?.ok&&data?.code!=='unmatched'))throw Error('Delivery event could not be recorded')
  }
  return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}})
 }catch{return new Response(null,{status:503})}
}
async function configureWebhook(req:Request,token:string){
 const {data:hookToken,error}=await service.rpc('console_brevo_delivery_setup',{p_bootstrap:token})
 if(error||!valid(hookToken))return new Response(null,{status:403})
 const webhookUrl=new URL(req.url).origin+new URL(req.url).pathname
 const headers={'api-key':key,'Content-Type':'application/json'}
 const listing=await fetch('https://api.brevo.com/v3/webhooks',{headers,signal:AbortSignal.timeout(15000)})
 let existing:Array<{url?:string;type?:string}>=[]
 if(listing.ok){const body=await listing.json();existing=Array.isArray(body.webhooks)?body.webhooks:[]}
 else{
  let info:unknown;try{info=await listing.json()}catch{}
  const safe=info&&typeof info==='object'?info as {code?:string;message?:string}:{}
  // Brevo returns 400/document_not_found when no transactional webhook exists.
  if(listing.status!==400||safe.code!=='document_not_found'){
   console.error('Brevo webhook list failure',listing.status,String(safe.code||'unknown').slice(0,80),String(safe.message||'').slice(0,180))
   return new Response(null,{status:502})
  }
 }
 if(existing.some((w:{url?:string;type?:string})=>w.url===webhookUrl&&w.type==='transactional'))
  return new Response(JSON.stringify({ok:true,already_present:true}),{headers:{'Content-Type':'application/json'}})
 const created=await fetch('https://api.brevo.com/v3/webhooks',{
  method:'POST',headers,signal:AbortSignal.timeout(15000),
  body:JSON.stringify({url:webhookUrl,type:'transactional',
   description:'Vimbre transactional email delivery events',
   events:['delivered','hardBounce','softBounce','blocked','invalid','deferred','spam'],
   headers:[{key:'X-Vimbre-Webhook-Token',value:hookToken}]})
 })
 if(!created.ok){let info:unknown;try{info=await created.json()}catch{};const safe=info&&typeof info==='object'?info as {code?:string;message?:string}:{};console.error('Brevo webhook creation failure',created.status,String(safe.code||'unknown').slice(0,80),String(safe.message||'').slice(0,180));return new Response(null,{status:502})}
 return new Response(JSON.stringify({ok:true,registered:true}),{headers:{'Content-Type':'application/json'}})
}
async function diagnoseDelivery(req:Request,token:string){
 // Internal-only investigation endpoint. Authentication is verified against
 // the encrypted dispatch secret; no API keys, email addresses or IDs are returned.
 const {error}=await service.rpc('console_brevo_delivery_setup',{p_bootstrap:token})
 if(error)return new Response(null,{status:403})
 const email=new URL(req.url).searchParams.get('email')||''
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return new Response(null,{status:400})
 const query=new URLSearchParams({email,days:'2',limit:'100'})
 const report=await fetch('https://api.brevo.com/v3/smtp/statistics/events?'+query.toString(),{
  headers:{'api-key':key},signal:AbortSignal.timeout(15000)
 })
 if(!report.ok)return new Response(JSON.stringify({ok:false,provider_status:report.status}),{status:502,headers:{'Content-Type':'application/json'}})
 const data=await report.json() as {events?:Array<{event?:string;date?:string;reason?:string}>}
 const events=(Array.isArray(data.events)?data.events:[]).map(e=>({
  event:typeof e.event==='string'?e.event.slice(0,50):'unknown',
  date:typeof e.date==='string'?e.date.slice(0,35):null,
  reason:typeof e.reason==='string'?e.reason.slice(0,250):null
 }))
 return new Response(JSON.stringify({ok:true,events}),{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
}
async function finishMail(hash:string,m:Mail,status:'accepted'|'failed',providerId:string|null){
 const {data,error}=await service.rpc('console_marketing_mail_finish',{p_hash:hash,p_id:m.id,p_lease:m.lease,p_status:status,p_message_id:providerId})
 if(error||!data?.ok)throw Error('Mail result could not be saved')
}

Deno.serve(async req=>{
 const reqUrl=new URL(req.url),token=reqUrl.searchParams.get('unsubscribe')
 if(token!==null){
  if(!valid(token))return response(html('This unsubscribe link is invalid.'),400)
  try{return await unsubscribe(req,token!)}catch{return response(html('We could not update your preference. Please try again.'),503)}
 }
 if(req.method!=='POST')return new Response(null,{status:405})
 if(req.headers.has('X-Vimbre-Webhook-Token'))return deliveryWebhook(req)
 const presented=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')?.[1]
 if(!presented)return new Response(null,{status:401})
 if(!key||!sender||!secret)return new Response(null,{status:503})
 const digest=await hash(presented)
 try{
  if(reqUrl.searchParams.get('setup')==='1')return await configureWebhook(req,presented)
  if(reqUrl.searchParams.get('diagnose')==='1')return await diagnoseDelivery(req,presented)
  for(let n=0;n<10;n++){
   const m=await call('claim',digest) as Mail|null
   if(!m)break
   const unsubscribeUrl='https://'+reqUrl.host+reqUrl.pathname+'?unsubscribe='+m.unsubscribe_token
   const content='Hello '+first(m.first_name)+',\n\n'+m.body+'\n\nView in Vimbre: https://vimbre.com'+m.link+'\n\nUnsubscribe from Vimbre marketing emails: '+unsubscribeUrl
   let accepted=false,providerId:string|null=null
   try{
    const result=await fetch('https://api.brevo.com/v3/smtp/email',{
     method:'POST',headers:{'Content-Type':'application/json','api-key':key},
     body:JSON.stringify({
       sender:{email:sender,name:'Vimbre'},to:[{email:m.email}],tags:['vimbre-q-'+m.id],
       subject:m.title,textContent:content,
       headers:{idempotencyKey:m.id}
     }),signal:AbortSignal.timeout(15000),redirect:'error'
    })
    if(result.ok){const response=await result.json() as {messageId?:unknown};providerId=typeof response.messageId==='string'?response.messageId:null;accepted=Boolean(providerId)}
   }catch{/* Unknown delivery outcome: do not automatically resend. */}
   await finishMail(digest,m,accepted?'accepted':'failed',providerId)
  }
  return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}})
 }catch{return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})}
})
