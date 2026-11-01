const livePrices=new Set(['price_1UVUXb4AwSci2kG6vvor5nsm','price_1UVUXg4AwSci2kG6AX2jfzEK','price_1UVUXm4AwSci2kG6lxKPqCNa'])
type Result={status:number;data:{ok:boolean;code?:string}}
type Access={data:{ok:boolean;code?:string;data?:{subscription_id:string}}|null;error:unknown}
type Dependencies={key:string|undefined;authorize:(company:string)=>Promise<Access>;fetch:typeof fetch;now:()=>number}
export async function extendTrial(input:{id?:unknown;trial_end?:unknown},deps:Dependencies):Promise<Result>{
 const fail=(status:number,code:string):Result=>({status,data:{ok:false,code}})
 if(typeof input.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.id)||typeof input.trial_end!=='string')return fail(400,'invalid_input')
 const until=Date.parse(input.trial_end),now=deps.now(),seconds=Math.floor(until/1000)
 if(!Number.isFinite(until)||until<=now||until>now+90*86400000)return fail(400,'invalid_input')
 const access=await deps.authorize(input.id)
 if(access.error||!access.data?.ok)return fail(403,access.data?.code||'access_denied')
 if(!deps.key||!/^(rk|sk)_live_/.test(deps.key))return fail(503,'billing_unavailable')
 const id=access.data.data?.subscription_id
 if(!id||!/^sub_[a-zA-Z0-9]+$/.test(id))return fail(400,'trial_unavailable')
 const endpoint='https://api.stripe.com/v1/subscriptions/'+encodeURIComponent(id)
 const headers={Authorization:'Bearer '+deps.key,'Stripe-Version':'2026-08-26.dahlia'}
 try{
  const response=await deps.fetch(endpoint,{headers,redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!response.ok)return fail(503,'billing_unavailable')
  const sub=await response.json(),item=sub.items?.data?.[0]
  if(sub.id!==id||sub.livemode!==true||sub.metadata?.application!=='vimbre'||sub.metadata?.company_id!==input.id||sub.items?.data?.length!==1||!livePrices.has(item?.price?.id)||item.quantity!==1)return fail(409,'billing_mismatch')
  if(sub.status!=='trialing'||!Number.isSafeInteger(sub.trial_end)||sub.trial_end*1000<=now||seconds<=sub.trial_end)return fail(409,'trial_unavailable')
  const updated=await deps.fetch(endpoint,{method:'POST',headers:{...headers,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'console-trial-'+id+'-'+seconds},body:new URLSearchParams({trial_end:String(seconds),proration_behavior:'none'}),redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!updated.ok)return fail(503,'billing_unavailable')
  const result=await updated.json()
  if(result.id!==id||result.livemode!==true||result.status!=='trialing'||result.trial_end!==seconds)return fail(503,'billing_unavailable')
  return {status:200,data:{ok:true}}
 }catch{return fail(503,'billing_unavailable')}
}
