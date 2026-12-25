export type Subscription={id:string;company_name:string;plan_name:string;amount_minor:number;currency:string;billing_interval:string;status:string;current_period_end:string|null;trial_end:string|null;cancel_at_period_end:boolean;failed_payment_count:number;cancellation_reason:string|null;updated_at:string}
export type Invoice={id:string;subscription_id:string|null;company_name:string;amount_due_minor:number;amount_paid_minor:number;currency:string;status:string;due_at:string|null;paid_at:string|null;hosted_invoice_url:string|null}
export const billingLabel=(value:string)=>({active:'Paying',trialing:'Trial',past_due:'Payment overdue',unpaid:'Unpaid',canceled:'Cancelled',incomplete:'Checkout incomplete',unknown:'Needs review',paid:'Paid',open:'Awaiting payment',void:'Void',uncollectible:'Uncollectible',draft:'Draft'}[value]??'Needs review')
export const tone=(status:string)=>['active','paid'].includes(status)?'paying':['trialing','open'].includes(status)?'trial':['past_due','unpaid','uncollectible'].includes(status)?'attention':'other'
export const money=(minor:number,currency:string)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:(currency||'GBP').toUpperCase()}).format((minor||0)/100)
/* Currencies are never added together. */
function byCurrency(rows:{currency:string;amount:number}[]){
 const totals=new Map<string,number>()
 for(const {currency,amount} of rows){const key=(currency||'GBP').toUpperCase();totals.set(key,(totals.get(key)??0)+amount)}
 return [...totals].sort(([a],[b])=>a==='GBP'?-1:b==='GBP'?1:a.localeCompare(b)).map(([currency,amount])=>money(amount,currency))
}
export const monthlyTotals=(subscriptions:Subscription[])=>byCurrency(subscriptions.filter(s=>s.status==='active').map(s=>({currency:s.currency,amount:s.amount_minor/(s.billing_interval==='year'?12:1)})))
const unpaid=(i:Invoice)=>i.status==='open'||i.status==='uncollectible'
export const outstandingTotals=(invoices:Invoice[])=>byCurrency(invoices.filter(unpaid).map(i=>({currency:i.currency,amount:Math.max(0,i.amount_due_minor-i.amount_paid_minor)})))
export type FollowUp={key:string;company:string;detail:string;when:string|null;view:'subscriptions'|'invoices';id:string}
/* Subscriptions with a failed payment, then invoices past their due date that are not already covered. */
export function followUps(subscriptions:Subscription[],invoices:Invoice[],now:number):FollowUp[]{
 const failing=subscriptions.filter(s=>s.status==='past_due'||s.status==='unpaid'),covered=new Set(failing.map(s=>s.id))
 return [...failing.map<FollowUp>(s=>({key:'s'+s.id,company:s.company_name,detail:billingLabel(s.status)+(s.failed_payment_count?`. ${s.failed_payment_count} failed ${s.failed_payment_count===1?'attempt':'attempts'}`:''),when:null,view:'subscriptions',id:s.id})),
  ...invoices.filter(i=>unpaid(i)&&i.due_at&&Date.parse(i.due_at)<now&&!(i.subscription_id&&covered.has(i.subscription_id))).map<FollowUp>(i=>({key:'i'+i.id,company:i.company_name,detail:`${money(i.amount_due_minor-i.amount_paid_minor,i.currency)} invoice was due`,when:i.due_at,view:'invoices',id:i.id}))]
}
