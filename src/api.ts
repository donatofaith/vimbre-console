import { createClient } from '@supabase/supabase-js'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const configured = Boolean(url && key)
export const supabase = createClient(url || 'https://unconfigured.supabase.co', key || 'unconfigured', { auth: { storageKey:'vimbre-console-session',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce' } })
export type Staff = {name:string;role:string;permissions:Record<string,string>}
export type Reply = {ok:true;data:unknown}|{ok:false;code:string}
export async function request(page:string,search='',pageNumber=0):Promise<Reply>{
 try {
  const {data,error}=await supabase.functions.invoke('console-api',{body:{page,search,page_number:pageNumber}})
  if(error){if(error.context instanceof Response){try{return await error.context.json()}catch{/* plain error below */}}return {ok:false,code:'unavailable'}}
  return data && typeof data.ok==='boolean'?data:{ok:false,code:'unavailable'}
 }catch{return {ok:false,code:'unavailable'}}
}
export function message(code:string){return ({access_denied:'You do not have access',session_expired:'Your session has ended. Sign in again.',rate_limited:'Too many requests. Wait a minute and try again.',not_available:'This page is not available.',invalid_input:'Check the title, message, recipients, and button link before saving.',invalid_recipients:'Choose valid recipients from the list before saving.',conflict:'This item changed. Refresh it and try again.',delivery_paused:'Message delivery is paused.',mfa_required:'Verify your sign in again.'} as Record<string,string>)[code] || 'We could not load this page. Try again.'}

