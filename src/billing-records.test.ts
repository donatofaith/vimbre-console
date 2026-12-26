import {expect,test} from 'vitest'
import {followUps,monthlyTotals,outstandingTotals,type Invoice,type Subscription} from './billing-records'
const sub=(id:string,status:string,amount_minor:number,currency='gbp',billing_interval='month'):Subscription=>({id,company_name:'Co '+id,plan_name:'Growth',amount_minor,currency,billing_interval,status,current_period_end:null,trial_end:null,cancel_at_period_end:false,failed_payment_count:2,cancellation_reason:null,updated_at:''})
const bill=(id:string,status:string,due_at:string|null,subscription_id:string|null=null,currency='gbp'):Invoice=>({id,subscription_id,company_name:'Co '+id,amount_due_minor:5000,amount_paid_minor:1000,currency,status,due_at,paid_at:null,hosted_invoice_url:null})
test('monthly totals cover active plans, spread yearly prices and keep currencies apart',()=>{
 expect(monthlyTotals([sub('a','active',2900),sub('b','active',120000,'gbp','year'),sub('c','active',1500,'usd'),sub('d','trialing',9900)])).toEqual(['£129.00','US$15.00'])
 expect(monthlyTotals([])).toEqual([])
})
test('outstanding totals use only the unpaid part',()=>{expect(outstandingTotals([bill('a','open',null),bill('b','paid',null),bill('c','uncollectible',null)])).toEqual(['£80.00'])})
test('follow ups skip invoices already covered by a failing subscription',()=>{
 const now=Date.parse('2026-12-25T00:00:00Z'),late='2026-12-20T00:00:00Z'
 expect(followUps([sub('s1','past_due',2900),sub('s2','active',2900)],[bill('i1','open',late,'s1'),bill('i2','open',late,'s2'),bill('i3','open','2026-12-30T00:00:00Z'),bill('i4','paid',late)],now).map(f=>f.key)).toEqual(['ss1','ii2'])
})
