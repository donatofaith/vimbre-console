type StripeInvoice={
 id?:unknown;livemode?:unknown;customer?:unknown;subscription?:unknown;parent?:{subscription_details?:{subscription?:unknown}};
 currency?:unknown;amount_due?:unknown;amount_paid?:unknown;status?:unknown;due_date?:unknown;
 status_transitions?:{paid_at?:unknown};hosted_invoice_url?:unknown;attempt_count?:unknown
}
const providerId=(value:unknown)=>typeof value==='string'?value:(value!==null&&typeof value==='object'&&'id'in value?String(value.id):null)
const timestamp=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0?new Date(value*1000).toISOString():null
export function invoiceSubscriptionId(invoice:StripeInvoice):string|null{
 return providerId(invoice.parent?.subscription_details?.subscription)??providerId(invoice.subscription)
}
/** Use only Stripe-verified invoice amounts. Reject mismatched objects, not just bad currencies. */
export function projectStripeInvoice(invoice:StripeInvoice,sub:{id:string;customer:unknown;livemode:boolean;items?:{data?:Array<{price?:{currency?:string}}>} }){
 const customer=providerId(sub.customer)
 const invoiceCustomer=providerId(invoice.customer)
 const subscriptionId=invoiceSubscriptionId(invoice)
 const priceCurrency=sub.items?.data?.[0]?.price?.currency
 if(invoice.livemode!==true||sub.livemode!==true||
    typeof invoice.id!=='string'||!/^in_[a-zA-Z0-9]+$/.test(invoice.id)||
    subscriptionId!==sub.id||!customer||invoiceCustomer!==customer||
    typeof invoice.currency!=='string'||invoice.currency!==priceCurrency||
    typeof invoice.amount_due!=='number'||typeof invoice.amount_paid!=='number'||
    !Number.isSafeInteger(invoice.amount_due)||!Number.isSafeInteger(invoice.amount_paid)||
    Number(invoice.amount_due)<0||Number(invoice.amount_paid)<0||
    (invoice.attempt_count!=null&&typeof invoice.attempt_count!=='number')||
    !Number.isSafeInteger(Number(invoice.attempt_count??0))||Number(invoice.attempt_count??0)<0)
    throw Error('Invoice does not match a verified subscription')
 const hosted=typeof invoice.hosted_invoice_url==='string'&&invoice.hosted_invoice_url.startsWith('https://invoice.stripe.com/')?
    invoice.hosted_invoice_url:null
 return {
  id:invoice.id,status:typeof invoice.status==='string'?invoice.status:'unknown',
  amount_due_minor:invoice.amount_due as number,amount_paid_minor:invoice.amount_paid as number,
  currency:invoice.currency,due_at:timestamp(invoice.due_date),
  paid_at:timestamp(invoice.status_transitions?.paid_at),
  hosted_invoice_url:hosted,attempt_count:Number(invoice.attempt_count??0)
 }
}
