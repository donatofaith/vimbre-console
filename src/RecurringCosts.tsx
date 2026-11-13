import {useCallback,useEffect,useState} from 'react'
import {supabase,message} from './api'
import './recurring-costs.css'

type RecurringCost={id:string;description:string;vendor:string|null;amount_minor:number;currency:string;category:string;next_due_on:string;active:boolean;recorded_renewals:number;source_expense_id:string}
function fmt(minor:number,currency:string){return new Intl.NumberFormat('en-GB',{style:'currency',currency,maximumFractionDigits:2}).format(minor/100)}
function date(value:string){return new Date(value+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}
async function recurringAction(action:string,payload:Record<string,unknown>={}):Promise<any>{
 const {data,error}=await supabase.rpc('console_recurring_expense_actions',{p_action:action,p_payload:payload})
 if(error||!data?.ok)throw Error(data?.code==='not_due'?'This renewal is not due yet. You can record payment from 14 days before the due date.':message(data?.code||'unavailable'))
 return data.data
}
export function RecurringCosts({onChange}:{onChange:()=>void}){
 const [items,setItems]=useState<RecurringCost[]>([])
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true)
 const [error,setError]=useState(''),[notice,setNotice]=useState('')
 const load=useCallback(async()=>{setLoading(true);setError('');try{setItems(await recurringAction('list'))}catch(e){setError(e instanceof Error?e.message:'Unable to load recurring costs')}finally{setLoading(false)}},[])
 useEffect(()=>{void load()},[load])
 async function change(action:'pause'|'resume'|'record_payment',item:RecurringCost){
  if(busy)return
  let reference=''
  if(action==='record_payment'){
   if(!window.confirm('Have you actually paid '+item.description+'? This records a new paid expense; it does not make a payment.'))return
   reference=window.prompt('Payment reference (optional). Leave blank if unavailable.','')||''
  }
  setBusy(true);setError('');setNotice('')
  try{
   await recurringAction(action,{id:item.id,payment_reference:reference})
   setNotice(action==='record_payment'?'Payment recorded. The next monthly due date has moved forward.':action==='pause'?'Monthly cost paused.':'Monthly cost resumed.')
   await load();onChange()
  }catch(e){setError(e instanceof Error?e.message:'Could not update recurring cost')}
  finally{setBusy(false)}
 }
 const now=new Date().toISOString().slice(0,10)
 return <section className="finance-recurring">
  <div className="finance-section-heading"><div><h3>Company subscriptions & recurring costs</h3><p>Track the subscriptions Vimbre pays for. Customer subscriptions that pay Vimbre are tracked under Billing → Subscriptions.</p></div></div>
  <p className="finance-recurring-note">To add a recurring subscription, open Expenses and select <strong>Make monthly</strong> on a paid expense. No automatic charge or paid expense is created. Record each actual renewal when it is paid.</p>
  {error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status" className="finance-notice">{notice}</p>}
  {loading?<p role="status">Loading recurring costs…</p>:items.length===0?<div className="card"><p>No monthly subscriptions recorded yet. You can turn the existing ChatGPT payment into a monthly schedule from Expenses.</p></div>:
  <div className="finance-recurring-list">{items.map(item=><article className="card finance-recurring-card" key={item.id}>
   <div className="finance-recurring-top"><div><h4>{item.description}</h4><p>{item.vendor||'Provider not recorded'}</p></div><span className={'finance-status '+(item.active?'paid':'unpaid')}>{item.active?'Active schedule':'Paused'}</span></div>
   <strong className="finance-recurring-amount">{fmt(item.amount_minor,item.currency)} <small>/ month</small></strong>
   <dl><div><dt>Next payment due</dt><dd>{date(item.next_due_on)} {item.active&&item.next_due_on<now?'· Overdue':''}</dd></div><div><dt>Renewals recorded</dt><dd>{item.recorded_renewals}</dd></div></dl>
   <p className="muted">This is a tracked expense, not a Stripe customer subscription. No payment is made automatically.</p>
   <div className="finance-recurring-buttons">
    {item.active&&<button type="button" className="primary" disabled={busy} onClick={()=>void change('record_payment',item)}>Record paid renewal</button>}
    <button type="button" className="secondary" disabled={busy} onClick={()=>void change(item.active?'pause':'resume',item)}>{item.active?'Pause schedule':'Resume schedule'}</button>
   </div>
  </article>)}</div>}
 </section>
}
