import{createClient}from'@supabase/supabase-js'
import{inboundHandler}from'./worker.ts'
const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
Deno.serve(inboundHandler({secret:Deno.env.get('VIMBRE_SUPPORT_INBOUND_SECRET')||'',domain:Deno.env.get('VIMBRE_SUPPORT_REPLY_DOMAIN')||'',async rpc(p){const{data,error}=await admin.rpc('console_support_inbound',{p_payload:p});if(error)throw Error('Unavailable');return data}}))
