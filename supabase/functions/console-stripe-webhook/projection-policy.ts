/**
 * Billing reporting policy for verified Stripe webhook subscriptions.
 * A discounted recurring contract cannot be represented as list-price MRR.
 * Preserve its real invoices but mark its projected subscription status "unknown"
 * until effective contracted recurring revenue is explicitly derived.
 */
type DiscountInput={
 discount?:unknown;
 discounts?:unknown;
 items?:{data?:Array<{discounts?:unknown}>}
};
function populatedDiscount(value:unknown):boolean {
 if(value===null||value===undefined||value===false)return false
 if(Array.isArray(value))return value.length>0
 // Unknown discount shape fails closed rather than treating it as full-price.
 return true
}
export function hasSubscriptionDiscount(input:DiscountInput):boolean{
 return populatedDiscount(input.discount)||
  populatedDiscount(input.discounts)||
  Boolean(input.items?.data?.some(item=>populatedDiscount(item.discounts)))
}
export function consoleSubscriptionStatus(status:string,input:DiscountInput):string{
 const statuses=new Set(['trialing','active','past_due','canceled','incomplete','unpaid'])
 return hasSubscriptionDiscount(input)?'unknown':statuses.has(status)?status:'unknown'
}
