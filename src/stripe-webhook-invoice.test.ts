import {describe,expect,it} from 'vitest'
import {invoiceSubscriptionId,projectStripeInvoice} from '../supabase/functions/console-stripe-webhook/invoice-policy'

const subscription={id:'sub_fixture',customer:'cus_fixture',livemode:true,items:{data:[{price:{currency:'gbp'}}]}}
function invoice(){
 return{id:'in_fixture',livemode:true,customer:'cus_fixture',parent:{subscription_details:{subscription:'sub_fixture'}},currency:'gbp',amount_due:1450,amount_paid:1450,status:'paid',due_date:null,status_transitions:{paid_at:1793577600},hosted_invoice_url:'https://invoice.stripe.com/i/fixture',attempt_count:1}
}
describe('Console webhook invoice validation',()=>{
 it('preserves the actual £14.50 discounted first paid invoice',()=>{
  expect(projectStripeInvoice(invoice(),subscription)).toMatchObject({amount_due_minor:1450,amount_paid_minor:1450,status:'paid',currency:'gbp'})
 })
 it('recognizes the newer expanded subscription representation',()=>{
  const i={...invoice(),parent:{subscription_details:{subscription:{id:'sub_fixture'}}}}
  expect(invoiceSubscriptionId(i)).toBe('sub_fixture')
  expect(projectStripeInvoice(i,subscription).id).toBe('in_fixture')
 })
 it('rejects a cross-subscription invoice, even with valid Stripe identifiers',()=>{
  const i={...invoice(),parent:{subscription_details:{subscription:'sub_other'}}}
  expect(()=>projectStripeInvoice(i,subscription)).toThrow('Invoice does not match')
 })
 it('rejects an invoice belonging to another Stripe customer',()=>{
  expect(()=>projectStripeInvoice({...invoice(),customer:'cus_other'},subscription)).toThrow()
 })
 it('rejects test-mode invoices in the live pipeline',()=>{
  expect(()=>projectStripeInvoice({...invoice(),livemode:false},subscription)).toThrow()
 })
 it('rejects invalid amounts, rather than counting unverifiable revenue',()=>{
  expect(()=>projectStripeInvoice({...invoice(),amount_due:-10},subscription)).toThrow()
  expect(()=>projectStripeInvoice({...invoice(),amount_paid:'1450'},subscription)).toThrow()
  expect(()=>projectStripeInvoice({...invoice(),currency:'usd'},subscription)).toThrow()
 })
 it('keeps an unpaid invoice unpaid and does not manufacture a payment date',()=>{
  const result=projectStripeInvoice({...invoice(),amount_due:2900,amount_paid:0,status:'open',status_transitions:{paid_at:null}},subscription)
  expect(result).toMatchObject({status:'open',amount_due_minor:2900,amount_paid_minor:0,paid_at:null})
 })
 it('rejects untrusted invoice URLs while retaining verified invoice data',()=>{
  expect(projectStripeInvoice({...invoice(),hosted_invoice_url:'https://example.org/billing'},subscription).hosted_invoice_url).toBeNull()
 })
})
