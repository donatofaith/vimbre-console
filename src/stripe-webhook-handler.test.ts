import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest'

const mocks=vi.hoisted(()=>({verify:vi.fn(),rpc:vi.fn(),fetch:vi.fn()}))
vi.mock('../supabase/functions/console-stripe-webhook/verify.ts',()=>({verifyStripe:mocks.verify}))
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({rpc:mocks.rpc})}))
let webhook:(req:Request)=>Promise<Response>
const companyId='11111111-1111-4111-8111-111111111111'
const subscription=()=>({
 id:'sub_fixture',livemode:true,customer:'cus_fixture',status:'active',
 metadata:{application:'vimbre',company_id:companyId},
 items:{data:[{quantity:1,price:{id:'price_fixture',unit_amount:2900,currency:'gbp',
  billing_scheme:'per_unit',recurring:{interval:'month',interval_count:1,usage_type:'licensed'}}}]},
 discounts:[],cancel_at_period_end:false,cancellation_details:{reason:null}
})
const invoice=(amountPaid:number,subscriptionId='sub_fixture')=>({
 id:'in_fixture',livemode:true,customer:'cus_fixture',parent:{subscription_details:{subscription:subscriptionId}},
 currency:'gbp',amount_due:amountPaid?amountPaid:2900,amount_paid:amountPaid,
 status:amountPaid?'paid':'open',due_date:null,status_transitions:{paid_at:amountPaid?1793577600:null},
 hosted_invoice_url:'https://invoice.stripe.com/i/fixture',attempt_count:amountPaid?1:2
})
const event=(type:string,object:unknown)=>({
 id:'evt_fixture',created:1793577600,livemode:true,type,data:{object}
})
const request=(evt:unknown)=>new Request('https://fixture.invalid/console-stripe-webhook',{
 method:'POST',headers:{'stripe-signature':'fixture'},
 body:JSON.stringify(evt)
})
const projected=()=>mocks.rpc.mock.calls[0]?.[1]?.p_payload

beforeEach(async()=>{
 vi.resetModules();vi.clearAllMocks()
 vi.stubGlobal('Deno',{env:{get:(key:string)=>({
  STRIPE_WEBHOOK_SECRET:'whsec_fixture',STRIPE_SECRET_KEY:'sk_live_fixture',
  STRIPE_PRICE_MAP:JSON.stringify({price_fixture:{name:'Starter',seats:10}}),
  SUPABASE_URL:'https://fixture.supabase.invalid',SUPABASE_SERVICE_ROLE_KEY:'service_fixture'
 } as Record<string,string>)[key]??null},serve:(cb:typeof webhook)=>{webhook=cb}})
 mocks.verify.mockResolvedValue(true)
 mocks.rpc.mockResolvedValue({error:null})
 mocks.fetch.mockImplementation(async(url:string)=>{
  if(url.includes('/subscriptions/'))return Response.json(subscription())
  if(url.includes('/invoices/'))return Response.json(invoice(1450))
  return new Response(null,{status:404})
 })
 vi.stubGlobal('fetch',mocks.fetch)
 await import('../supabase/functions/console-stripe-webhook/index.ts')
})
afterEach(()=>vi.unstubAllGlobals())

describe('signed Console Stripe webhook lifecycle',()=>{
 it('stores actual discounted paid invoices without treating list price as recurring revenue',async()=>{
  mocks.fetch.mockImplementation(async(url:string)=>{
   if(url.includes('/subscriptions/'))return Response.json({...subscription(),discounts:['di_cyber_monday']})
   if(url.includes('/invoices/'))return Response.json(invoice(1450))
   return new Response(null,{status:404})
  })
  expect((await webhook(request(event('invoice.paid',{id:'in_fixture'})))).status).toBe(204)
  expect(projected()?.subscription).toMatchObject({status:'unknown',amount_minor:2900})
  expect(projected()?.invoice).toMatchObject({status:'paid',amount_due_minor:1450,amount_paid_minor:1450})
 })
 it('records failed invoices as unpaid without manufacturing received revenue',async()=>{
  mocks.fetch.mockImplementation(async(url:string)=>{
   if(url.includes('/subscriptions/'))return Response.json({...subscription(),status:'past_due'})
   if(url.includes('/invoices/'))return Response.json(invoice(0))
   return new Response(null,{status:404})
  })
  expect((await webhook(request(event('invoice.payment_failed',{id:'in_fixture'})))).status).toBe(204)
  expect(projected()?.subscription.status).toBe('past_due')
  expect(projected()?.invoice).toMatchObject({status:'open',amount_due_minor:2900,amount_paid_minor:0,paid_at:null,attempt_count:2})
 })
 it('projects cancellation rather than an active recurring subscription',async()=>{
  mocks.fetch.mockImplementation(async(url:string)=>url.includes('/subscriptions/')?
   Response.json({...subscription(),status:'canceled'}):new Response(null,{status:404}))
  expect((await webhook(request(event('customer.subscription.deleted',{id:'sub_fixture'})))).status).toBe(204)
  expect(projected()?.subscription.status).toBe('canceled')
 })
 it('blocks invalid signatures before any provider or database calls',async()=>{
  mocks.verify.mockResolvedValue(false)
  expect((await webhook(request(event('invoice.paid',{id:'in_fixture'})))).status).toBe(400)
  expect(mocks.fetch).not.toHaveBeenCalled()
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('never syncs an invoice belonging to a different subscription',async()=>{
  mocks.fetch.mockImplementation(async(url:string)=>{
   if(url.includes('/subscriptions/'))return Response.json(subscription())
   if(url.includes('/invoices/'))return Response.json(invoice(1450,'sub_wrong'))
   return new Response(null,{status:404})
  })
  expect((await webhook(request(event('invoice.paid',{id:'in_fixture'})))).status).toBe(503)
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('does not sync a subscription for an unrelated product',async()=>{
  mocks.fetch.mockImplementation(async(url:string)=>url.includes('/subscriptions/')?
   Response.json({...subscription(),metadata:{application:'other-product',company_id:companyId}}):new Response(null,{status:404}))
  expect((await webhook(request(event('customer.subscription.updated',{id:'sub_fixture'})))).status).toBe(503)
  expect(mocks.rpc).not.toHaveBeenCalled()
 })
 it('returns a retry response if the finance projection cannot be committed',async()=>{
  mocks.rpc.mockResolvedValue({error:{message:'temporary database failure'}})
  expect((await webhook(request(event('customer.subscription.updated',{id:'sub_fixture'})))).status).toBe(503)
 })
})
