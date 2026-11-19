import {createClient}from '@supabase/supabase-js'
import {verifyStripe}from './verify.ts'
import {consoleSubscriptionStatus}from './projection-policy.ts'
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return new Response(null,{status:405})
 const secret=Deno.env.get('STRIPE_WEBHOOK_SECRET'),key=Deno.env.get('STRIPE_SECRET_KEY'),mapping=Deno.env.get('STRIPE_PRICE_MAP')
 if(!secret||!key||!mapping)return new Response(null,{status:503})
 try{
  const raw=await req.text();if(raw.length>1048576)return new Response(null,{status:413})
  if(!await verifyStripe(raw,req.headers.get('stripe-signature')||'',secret))return new Response(null,{status:400})
  const event=JSON.parse(raw);if(event.livemode!==true||!key.startsWith('sk_live_'))return new Response(null,{status:400})
  if(!['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','invoice.paid','invoice.payment_failed','invoice.updated','invoice.finalized','invoice.voided'].includes(event.type))return new Response(null,{status:204})
  const stripe=async(path:string)=>{const r=await fetch('https://api.stripe.com/v1/'+path,{headers:{Authorization:'Bearer '+key,'Stripe-Version':'2025-09-30.clover'},signal:AbortSignal.timeout(10000),redirect:'error'});if(!r.ok)throw Error('Stripe unavailable');return r.json()}
  const object=event.data?.object
  const invoice=event.type.startsWith('invoice.')?await stripe('invoices/'+encodeURIComponent(object.id)):null
  const subscriptionId=invoice?(typeof invoice.subscription==='string'?invoice.subscription:(typeof invoice.parent?.subscription_details?.subscription==='string'?invoice.parent.subscription_details.subscription:invoice.parent?.subscription_details?.subscription?.id)):object.id
  if(typeof subscriptionId!=='string'||!/^sub_[a-zA-Z0-9]+$/.test(subscriptionId))return new Response(null,{status:204})
  const sub=await stripe('subscriptions/'+subscriptionId),items=sub.items?.data,plans=JSON.parse(mapping)
  // Complex prices need an explicit billing policy rather than an invented total.
  if(items?.length!==1)throw Error('Unsupported billing shape')
  const item=items[0],price=item.price,plan=plans[price.id]
  if(!plan||typeof plan.name!=='string'||!Number.isSafeInteger(plan.seats)||plan.seats<1||!Number.isSafeInteger(price.unit_amount)||!['month','year'].includes(price.recurring?.interval)||price.recurring.interval_count!==1||price.recurring.usage_type!=='licensed'||price.billing_scheme!=='per_unit'||!Number.isSafeInteger(item.quantity)||item.quantity<1)throw Error('Plan mapping required')
  const companyId=sub.metadata?.company_id;if(typeof companyId!=='string'||!/^[0-9a-f-]{36}$/i.test(companyId))throw Error('Company mapping required')
  const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
  const stamp=(n:number|null|undefined)=>typeof n==='number'?new Date(n*1000).toISOString():null
  const payload={event_id:event.id,event_created:event.created,live:event.livemode,subscription:{id:sub.id,customer_id:typeof sub.customer==='string'?sub.customer:sub.customer?.id,company_id:companyId,plan_name:plan.name,seat_limit:plan.seats,amount_minor:price.unit_amount*item.quantity,currency:price.currency,billing_interval:price.recurring.interval,status:consoleSubscriptionStatus(sub.status,sub),current_period_end:stamp(item.current_period_end??sub.current_period_end),trial_end:stamp(sub.trial_end),cancel_at_period_end:Boolean(sub.cancel_at_period_end),cancellation_reason:sub.cancellation_details?.reason||null},invoice:invoice?{id:invoice.id,status:invoice.status||'unknown',amount_due_minor:invoice.amount_due,amount_paid_minor:invoice.amount_paid,currency:invoice.currency,due_at:stamp(invoice.due_date),paid_at:stamp(invoice.status_transitions?.paid_at),hosted_invoice_url:invoice.hosted_invoice_url,attempt_count:invoice.attempt_count}:null}
  const {error}=await admin.rpc('console_billing_sync',{p_payload:payload});return new Response(null,{status:error?503:204})
 }catch{return new Response(null,{status:503})}
})
