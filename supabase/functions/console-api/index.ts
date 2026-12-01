import { createClient } from '@supabase/supabase-js'
import { analyticsReport, analyticsRole, publishedPaths, realtimeReport } from './analytics.ts'
import { isConsoleOriginAllowed } from './origin.ts'
const extraAllowedOrigin = Deno.env.get('CONSOLE_ALLOWED_ORIGIN')
Deno.serve(async req=>{
 const origin=req.headers.get('origin')
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':isConsoleOriginAllowed(origin,extraAllowedOrigin)&&origin?origin:'https://admin.vimbre.com','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version','Access-Control-Allow-Methods':'POST, OPTIONS'}
 const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers})
 if(origin&&!isConsoleOriginAllowed(origin,extraAllowedOrigin))return reply(403,{ok:false,code:'access_denied'})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return reply(405,{ok:false,code:'invalid_input'})
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
 if(!token)return reply(401,{ok:false,code:'sign_in'})
 try{
  const client=createClient(Deno.env.get('SUPABASE_URL')??'',Deno.env.get('SUPABASE_ANON_KEY')??'',{global:{headers:{Authorization:`Bearer ${token}`},fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(10000)})},auth:{persistSession:false,autoRefreshToken:false}})
  const {data:user,error:authError}=await client.auth.getUser(token)
  if(authError||!user.user?.email_confirmed_at||user.user.is_anonymous)return reply(401,{ok:false,code:'sign_in'})
  const reader=req.body?.getReader();if(!reader)return reply(400,{ok:false,code:'invalid_input'})
  const chunks:Uint8Array[]=[];let size=0
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return reply(400,{ok:false,code:'invalid_input'})}chunks.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>!['page','search','page_number'].includes(k))||typeof body.page!=='string'||!(/^[a-z_]{1,40}$/).test(body.page)||typeof (body.search??'')!=='string'||(body.search??'').length>80||!Number.isInteger(body.page_number??0)||(body.page_number??0)<0||(body.page_number??0)>10000)return reply(400,{ok:false,code:'invalid_input'})
  if(body.page==='analytics'||body.page==='analytics_realtime'){
   const {data:gate,error:gateError}=await client.rpc('console_request',{p_page:'self',p_search:'',p_page_number:0})
   if(gateError||!gate)return reply(503,{ok:false,code:'unavailable'})
   if(!gate.ok)return reply(gate.code==='rate_limited'?429:403,{ok:false,code:gate.code})
   if(!analyticsRole(gate.data?.role))return reply(403,{ok:false,code:'access_denied'})
   if(body.page==='analytics_realtime'){const result=await realtimeReport(name=>Deno.env.get(name));return reply(result.status,result.body)}
   const [pages,posts]=await Promise.all([client.rpc('website_pages',{p_slug:null}),client.rpc('website_blog',{p_slug:null})])
   if(pages.error||posts.error)return reply(503,{ok:false,code:'ga4_catalog_unavailable'})
   const result=await analyticsReport(body.search??'',name=>Deno.env.get(name),publishedPaths(pages.data,posts.data))
   return reply(result.status,result.body)
  }
  const {data,error}=await client.rpc('console_request',{p_page:body.page,p_search:body.search??'',p_page_number:body.page_number??0})
  if(error)return reply(503,{ok:false,code:'unavailable'})
  return reply(data.ok?200:data.code==='rate_limited'?429:403,data)
 }catch{return reply(503,{ok:false,code:'unavailable'})}
})
