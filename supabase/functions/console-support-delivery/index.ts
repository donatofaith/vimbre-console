import {createClient} from '@supabase/supabase-js'
import {supportDeliveryHandler} from './handler.ts'
const key=Deno.env.get('BREVO_TRANSACTIONAL_KEY')
Deno.serve(supportDeliveryHandler({configured:Boolean(key),async authorize(token,ticket){
 const caller=createClient(Deno.env.get('SUPABASE_URL')??'',Deno.env.get('SUPABASE_ANON_KEY')??'',{global:{headers:{Authorization:'Bearer '+token},fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(10000)})},auth:{persistSession:false,autoRefreshToken:false}})
 const identity=await caller.auth.getUser(token)
 if(identity.error||!identity.data.user?.email_confirmed_at)return {ok:false,code:'sign_in'}
 const {data,error}=await caller.rpc('console_support_actions',{p_action:'support_detail',p_payload:{ticket_id:ticket}})
 return error?{ok:false,code:'access_denied'}:data
},async provider(path,query){
 // Fixed provider host, GET only, and no secret or raw provider error in responses/logs.
 const response=await fetch('https://api.brevo.com/v3/'+path+'?'+query,{headers:{'api-key':key!},method:'GET',redirect:'error',signal:AbortSignal.timeout(10000)})
 if(!response.ok)throw Error('Delivery unavailable')
 return response.json()
}}))
