import {useEffect,useState} from 'react'
import {supabase,message} from './api'
import './billing-sync-status.css'

type Diagnostics={
 observed_at:string;source:'database_observations_only'
 vimbre_live_event_count:number;vimbre_last_event_at:string|null
 console_live_event_count:number;console_last_live_event_at:string|null
 console_live_subscription_count:number;console_active_subscription_count:number;console_trialing_subscription_count:number;console_last_subscription_at:string|null
 console_invoice_count:number;console_paid_invoice_count:number;console_last_invoice_at:string|null
 vimbre_billing_account_count:number;vimbre_accounts_with_subscription_count:number
 provider_reachability_checked:false;provider_webhook_endpoint_checked:false
}
function datum(value:number){return Number.isFinite(value)?new Intl.NumberFormat('en-GB').format(value):'Not recorded'}
function checkedAt(value:string|null){return value?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(value)):'No event recorded'}
export function BillingSyncStatus({role}:{role:string}){
 const permitted=role==='owner'||role==='finance'
 const [data,setData]=useState<Diagnostics|null>(null),[loading,setLoading]=useState(permitted),[error,setError]=useState('')
 const [refresh,setRefresh]=useState(0)
 useEffect(()=>{
  if(!permitted)return
  let live=true;setLoading(true);setError('')
  void (async()=>{
   const {data:response,error:failure}=await supabase.rpc('console_billing_sync_status')
   if(!live)return
   if(failure||!response?.ok||!response?.data)throw new Error(failure?.message||message(response?.code||'unavailable'))
   setData(response.data as Diagnostics);setLoading(false)
  })().catch(e=>{if(live){setData(null);setLoading(false);setError(e instanceof Error?e.message:'Billing data could not be inspected.')}})
  return()=>{live=false}
 },[permitted,refresh])
 if(!permitted)return null
 return <section className="card billing-sync" aria-label="Billing records diagnostics">
  <div className="billing-sync-heading"><div><h2>Billing data status</h2><p>What is currently recorded in Vimbre and the Console database.</p></div><button className="secondary" disabled={loading} onClick={()=>setRefresh(x=>x+1)}>{loading?'Checking…':'Refresh status'}</button></div>
  {loading?<p role="status">Checking recorded billing events…</p>:error?<p className="error" role="alert">Billing diagnostics could not load: {error}</p>:data&&<>
   <div className="billing-sync-message">{data.vimbre_live_event_count===0&&data.console_live_event_count===0?
     'No live billing events have been recorded in either system. This does not confirm whether the Stripe webhook can receive future events.':
     data.vimbre_live_event_count>0&&data.console_live_event_count===0?
     'Vimbre has received live billing events, but the Console has not recorded any. Investigate the Console webhook and projection.':
     data.console_live_event_count>0&&data.console_live_subscription_count===0?
     'The Console has received live events but has no subscription projection. Confirm whether the events relate to subscriptions and inspect processing logs.':
     'Recorded event data is available. Confirm individual subscriptions and invoices before treating the reporting snapshot as verified.'}</div>
   <div className="billing-sync-grid">
    <div><span>Vimbre live webhook events</span><strong>{datum(data.vimbre_live_event_count)}</strong><small>Latest: {checkedAt(data.vimbre_last_event_at)}</small></div>
    <div><span>Console live webhook events</span><strong>{datum(data.console_live_event_count)}</strong><small>Latest: {checkedAt(data.console_last_live_event_at)}</small></div>
    <div><span>Live subscriptions in Console</span><strong>{datum(data.console_live_subscription_count)}</strong><small>{datum(data.console_active_subscription_count)} active, {datum(data.console_trialing_subscription_count)} trialing</small></div>
    <div><span>Invoices in Console</span><strong>{datum(data.console_invoice_count)}</strong><small>{datum(data.console_paid_invoice_count)} marked paid</small></div>
   </div>
   <details className="billing-sync-details"><summary>Additional checks and limitations</summary><dl>
    <div><dt>Live billing account mappings</dt><dd>{datum(data.vimbre_billing_account_count)}</dd></div>
    <div><dt>Mappings with a subscription ID</dt><dd>{datum(data.vimbre_accounts_with_subscription_count)}</dd></div>
    <div><dt>Last Console subscription update</dt><dd>{checkedAt(data.console_last_subscription_at)}</dd></div>
    <div><dt>Last Console invoice update</dt><dd>{checkedAt(data.console_last_invoice_at)}</dd></div>
   </dl><p>These database checks do not contact Stripe or verify webhook endpoint health. An access code Business entitlement is not a paying subscription, and sandbox payments are excluded from live event totals.</p></details>
  </>}
 </section>
}
