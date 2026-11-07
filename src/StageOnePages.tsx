import {useEffect,useState} from 'react'
import {FinanceWorkspace} from './CompanyFinance'
import {supabase,message} from './api'
import './stage-one.css'
import './billing-layout.css'
type Subscription={id:string;company_name:string;plan_name:string;amount_minor:number;currency:string;billing_interval:string;status:string;current_period_end:string|null;trial_end:string|null;cancel_at_period_end:boolean;failed_payment_count:number;cancellation_reason:string|null;updated_at:string}
type Invoice={id:string;subscription_id:string|null;company_name:string;amount_due_minor:number;amount_paid_minor:number;currency:string;status:string;due_at:string|null;paid_at:string|null;hosted_invoice_url:string|null}
type Result={ok:boolean;code?:string;data?:any}
const rpc=async(action:string,payload:Record<string,unknown>={}):Promise<Result>=>{try{const {data,error}=await supabase.rpc('console_support_actions',{p_action:action,p_payload:payload});if(error)return {ok:false,code:'unavailable'};return data as Result}catch{return {ok:false,code:'unavailable'}}}
const date=(s:string|null|undefined)=>s?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(s)):'Not recorded'
const money=(minor:number,currency:string)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:(currency||'gbp').toUpperCase()}).format((minor||0)/100)
function Notice({error,notice}:{error:string;notice:string}){return <>{error&&<p className="stage-error" role="alert">{error}</p>}{notice&&<p className="stage-notice" role="status">{notice}</p>}</>}
const billingLabel=(value:string)=>({active:'Paying',trialing:'Trial',past_due:'Payment overdue',unpaid:'Unpaid',canceled:'Cancelled',incomplete:'Checkout incomplete',unknown:'Needs review',paid:'Paid',open:'Awaiting payment',void:'Void',uncollectible:'Uncollectible',draft:'Draft'}[value]??'Needs review')
export function BillingPage({role}:{role:string}){
 const [subscriptions,setSubscriptions]=useState<Subscription[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(true),[refresh,setRefresh]=useState(0)
 const [checkedAt,setCheckedAt]=useState<string|null>(null)
 const [search,setSearch]=useState(''),[view,setView]=useState('subscriptions'),[status,setStatus]=useState('all'),[selected,setSelected]=useState('')
 const finance=role==='owner'||role==='finance'
 useEffect(()=>{
  let live=true,pending=false
  async function load(){
   if(pending||document.visibilityState==='hidden')return
   pending=true
   const r=await rpc('billing_list')
   pending=false
   if(!live)return
   if(r?.ok&&Array.isArray(r.data?.subscriptions)&&Array.isArray(r.data?.invoices)){
    setSubscriptions(r.data.subscriptions)
    setInvoices(r.data.invoices)
    setCheckedAt(new Date().toISOString())
    setError('')
   }else{
    setSubscriptions([])
    setInvoices([])
    setCheckedAt(null)
    setError(r?.code==='unavailable'||!r?.code?'Billing records could not be loaded. Use Refresh to retry.':message(r.code))
   }
   setBusy(false)
  }
  function refreshVisible(){void load()}
  refreshVisible()
  const interval=window.setInterval(refreshVisible,60000)
  document.addEventListener('visibilitychange',refreshVisible)
  return()=>{
   live=false
   window.clearInterval(interval)
   document.removeEventListener('visibilitychange',refreshVisible)
  }
 },[refresh,role])
 const matches=(company:string,state:string)=>company.toLowerCase().includes(search.trim().toLowerCase())&&(status==='all'||state===status)
 const rows=subscriptions.filter(s=>matches(s.company_name,s.status)),bills=invoices.filter(i=>matches(i.company_name,i.status)),detail=subscriptions.find(s=>s.id===selected)
 const monthly=subscriptions.filter(s=>s.status==='active').reduce<Record<string,number>>((totals,s)=>{if(typeof s.amount_minor==='number'){const currency=s.currency.toLowerCase();totals[currency]=(totals[currency]||0)+s.amount_minor/(s.billing_interval==='year'?12:1)}return totals},{})
 const states=view==='subscriptions'?['active','trialing','past_due','unpaid','canceled','incomplete','unknown']:['paid','open','draft','void','uncollectible']
 return <section className="stage-page billing-page">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Billing</h1><p>Subscriptions and invoices</p>{checkedAt&&!error&&<p className="muted">Console checked {date(checkedAt)} · London time</p>}</div><button className="secondary" disabled={busy} onClick={()=>{setBusy(true);setRefresh(n=>n+1)}}>{busy?'Refreshing…':'Refresh'}</button></div>
  <Notice error={error} notice=""/>
  {!error&&(subscriptions.length>=500||invoices.length>=500)&&<p className="muted">Showing up to 500 recent records in each list. Totals and search use the records shown here.</p>}
  {finance&&!error&&<div className="billing-overview">{['GBP','USD','NGN'].map(currency=><article className="card" key={currency}><span>Monthly plan value · {currency}</span><strong>{money(monthly[currency.toLowerCase()]||0,currency)}</strong><small>Active subscriptions</small></article>)}<article className="card"><span>Paying subscriptions</span><strong>{subscriptions.filter(s=>s.status==='active').length}</strong><small>Currently active</small></article><article className="card"><span>Payments need attention</span><strong>{subscriptions.filter(s=>['past_due','unpaid'].includes(s.status)).length}</strong><small>Overdue or unpaid</small></article></div>}
  <div className="billing-records card">
   <div className="billing-toolbar"><div className="billing-views" role="group" aria-label="Billing records"><button aria-pressed={view==='subscriptions'} onClick={()=>{setView('subscriptions');setStatus('all')}}>Subscriptions</button>{finance&&<button aria-pressed={view==='invoices'} onClick={()=>{setView('invoices');setStatus('all')}}>Invoices</button>}{finance&&<button aria-pressed={view==='finance'} onClick={()=>setView('finance')}>Company finances</button>}</div><div className="billing-filters"><label><span className="sr-only">Search companies</span><input placeholder="Search companies" value={search} onChange={e=>setSearch(e.target.value)}/></label><label><span className="sr-only">Billing status</span><select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option>{states.map(s=><option value={s} key={s}>{billingLabel(s)}</option>)}</select></label></div></div>
   {busy&&view!=='finance'?<p role="status" className="billing-empty">Loading billing…</p>:view==='finance'?<FinanceWorkspace role={role}/>:error?null:view==='subscriptions'?(rows.length?<div className="table-wrap"><table><thead><tr><th>Company</th><th>Plan</th><th>Status</th>{finance&&<th>Plan price</th>}<th>Renewal</th>{finance&&<th>Failed payments</th>}</tr></thead><tbody>{rows.map(s=><tr key={s.id}><td data-label="Company"><button className="billing-company" aria-expanded={selected===s.id} onClick={()=>setSelected(selected===s.id?'':s.id)}>{s.company_name}</button></td><td data-label="Plan">{s.plan_name}</td><td data-label="Status"><span className={'status status-'+s.status}>{billingLabel(s.status)}</span></td>{finance&&<td data-label="Price">{s.status==='unknown'?'Review in Stripe':money(s.amount_minor,s.currency)+' / '+(s.billing_interval==='year'?'year':'month')}</td>}<td data-label="Renewal">{date(s.current_period_end)}</td>{finance&&<td data-label="Failed payments">{s.failed_payment_count}</td>}</tr>)}</tbody></table></div>:<div className="billing-empty"><h2>{search||status!=='all'?'No matching subscriptions':'No subscription records yet'}</h2><p>{search||status!=='all'?'Try another company or status.':'Subscriptions will appear here after Stripe sends a billing update.'}</p></div>):(bills.length?<div className="table-wrap"><table><thead><tr><th>Company</th><th>Amount due</th><th>Paid</th><th>Status</th><th>Due date</th><th>Invoice</th></tr></thead><tbody>{bills.map(i=><tr key={i.id}><td data-label="Company">{i.company_name}</td><td data-label="Amount due">{money(i.amount_due_minor,i.currency)}</td><td data-label="Paid">{money(i.amount_paid_minor,i.currency)}</td><td data-label="Status">{billingLabel(i.status)}</td><td data-label="Due date">{date(i.due_at)}</td><td data-label="Invoice">{i.hosted_invoice_url?.startsWith('https://invoice.stripe.com/')?<a href={i.hosted_invoice_url} target="_blank" rel="noreferrer">Open invoice</a>:'No invoice link'}</td></tr>)}</tbody></table></div>:<div className="billing-empty"><h2>{search||status!=='all'?'No matching invoices':'No invoices yet'}</h2><p>Invoices appear when Stripe sends an invoice update.</p></div>)}
  </div>
  {detail&&view==='subscriptions'&&rows.some(s=>s.id===detail.id)&&!busy&&!error&&<section className="card billing-details" aria-label="Subscription details"><div className="billing-details-heading"><h2>{detail.company_name}</h2><button className="secondary" onClick={()=>setSelected('')}>Close details</button></div><dl><div><dt>Plan</dt><dd>{detail.plan_name}</dd></div><div><dt>Status</dt><dd>{billingLabel(detail.status)}</dd></div><div><dt>Trial ends</dt><dd>{date(detail.trial_end)}</dd></div><div><dt>Renewal</dt><dd>{date(detail.current_period_end)}</dd></div>{finance&&<><div><dt>Cancellation</dt><dd>{detail.cancel_at_period_end?'Ends at the next renewal':detail.status==='canceled'?'Cancelled':'No cancellation scheduled'}</dd></div><div><dt>Cancellation reason</dt><dd>{detail.cancellation_reason?.replaceAll('_',' ')||'Not provided'}</dd></div></>}</dl>{finance&&/^sub_[a-zA-Z0-9]+$/.test(detail.id)&&<a className="billing-provider" href={'https://dashboard.stripe.com/subscriptions/'+detail.id} target="_blank" rel="noreferrer">Open subscription in Stripe ↗</a>}</section>}
  {finance&&<p className="muted">Manage refunds and payment methods in Stripe.</p>}
 </section>
}
