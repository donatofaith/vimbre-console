import {deliveryReport} from './report.ts'
type Authorization={ok:boolean;code?:string;data?:{ticket:{customer_email:string;ticket_number:number;created_at:string};delivery?:unknown[]}}
type Dependencies={configured:boolean;authorize:(token:string,ticket:string)=>Promise<Authorization>;provider:(path:string,query:URLSearchParams)=>Promise<unknown>}
const origins=new Set(['https://admin.vimbre.com','http://localhost:5173','http://127.0.0.1:5173'])
export function supportDeliveryHandler(deps:Dependencies){return async(req:Request)=>{
 const origin=req.headers.get('origin'),headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':origin&&origins.has(origin)?origin:'https://admin.vimbre.com','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version','Access-Control-Allow-Methods':'POST, OPTIONS'}
 const reply=(status:number,data:unknown)=>Response.json(data,{status,headers})
 if(origin&&!origins.has(origin))return reply(403,{ok:false,code:'access_denied'})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return reply(405,{ok:false,code:'invalid_input'})
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
 if(!token)return reply(401,{ok:false,code:'sign_in'})
 try{
  if(Number(req.headers.get('content-length')??0)>1000)return reply(413,{ok:false,code:'invalid_input'})
  const raw=await req.text();if(raw.length>1000)return reply(413,{ok:false,code:'invalid_input'})
  let body;try{body=JSON.parse(raw)}catch{return reply(400,{ok:false,code:'invalid_input'})}
  if(!body||typeof body.ticket_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.ticket_id))return reply(400,{ok:false,code:'invalid_input'})
  const result=await deps.authorize(token,body.ticket_id)
  if(!result.ok)return reply(result.code==='sign_in'?401:403,{ok:false,code:result.code||'access_denied'})
  // Only Owner and Support receive delivery metadata from the guarded existing RPC.
  if(!result.data||!Array.isArray(result.data.delivery))return reply(403,{ok:false,code:'access_denied'})
  if(!deps.configured)return reply(503,{ok:false,code:'delivery_unavailable'})
  return reply(200,{ok:true,data:await deliveryReport(result.data.ticket,deps.provider)})
 }catch{return reply(503,{ok:false,code:'delivery_unavailable'})}
}}
