import {useEffect,useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import {FinanceWorkspace} from './CompanyFinance'
import {GeneralLedger} from './GeneralLedger'
import {supabase} from './api'
import './stage-one.css'
import './billing-layout.css'
type Subscription={id:string;company_name:string;plan_name:string;amount_minor:number;currency:string;billing_interval:string;status:string;current_period_end:string|null;trial_end:string|null;cancel_at_period_end:boolean;failed_payment_count:number;cancellation_reason:string|null;updated_at:string}
type Invoice={id:string;subscription_id:string|null;company_name:string;amount_due_minor:number;amount_paid_minor:number;currency:string;status:string;due_at:string|null;paid_at:string|null;hosted_invoice_url:string|null}
type Result={ok:boolean;code?:string;data?:any}
const rpc=async(action:string,payload:Record<string,unknown>={}):Promise<Result>=>{try{const {data,error}=await supabase.rpc('console_support_actions',{p_action:action,p_payload:payload});if(error)return {ok:false,code:'unavailable'};return data as Result}catch{return {ok:false,code:'unavailable'}}}
const date=(s:string|null|undefined)=>s?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(s)):'Not recorded'
function Notice({error,notice}:{error:string;notice:string}){return <>{error&&<p className="stage-error" role="alert">{error}</p>}{notice&&<p className="stage-notice" role="status">{notice}</p>}</>}
const billingLabel=(value:string)=>({active:'Paying',trialing:'Trial',past_due:'Payment overdue',unpaid:'Unpaid',canceled:'Cancelled',incomplete:'Checkout incomplete',unknown:'Needs review',paid:'Paid',open:'Awaiting payment',void:'Void',uncollectible:'Uncollectible',draft:'Draft'}[value]??'Needs review')
export function BillingPage({role}:{role:string}){
 const [searchParams,setSearchParams]=useSearchParams()
 const requestedTab=searchParams.get('tab')
 const initialBillingTab=['overview','subscriptions','invoices','company-finances','accounting'].includes(requestedTab||'')?requestedTab!:'overview'
 const requestedFinanceTab=searchParams.get('finance')
 const financeTab=['overview','expenses','salaries','recurring','register'].includes(requestedFinanceTab||'')?requestedFinanceTab as 'overview'|'expenses'|'salaries'|'recurring'|'register':'overview'
 const [subscriptions,setSubscriptions]=useState<Subscription[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(true),[refresh,setRefresh]=useState(0)
 const [search,setSearch]=useState(''),[view,setView]=useState(initialBillingTab),[status,setStatus]=useState('all'),[selected,setSelected]=useState('')
 const finance=role==='owner'||role==='finance'
 useEffect(()=>{if(view!==initialBillingTab)setView(initialBillingTab)},[initialBillingTab])
 useEffect(()=>{let live=true;async function load(){const r=await rpc('billing_list');if(!live)return;if(r?.ok&&Array.isArray(r.data?.subscriptions)&&Array.isArray(r.data?.invoices)){setSubscriptions(r.data.subscriptions);setInvoices(r.data.invoices);setError('')}else{setError('Billing records could not be loaded.');}setBusy(false)};void load();return()=>{live=false}},[refresh,role])
 const money=(n:number,c:string)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:(c||'GBP').toUpperCase()}).format((n||0)/100)
 const rows=subscriptions.filter(s=>s.company_name.toLowerCase().includes(search.trim().toLowerCase())&&(status==='all'||s.status===status))
 const bills=invoices.filter(i=>i.company_name.toLowerCase().includes(search.trim().toLowerCase())&&(status==='all'||i.status===status))
 const active=subscriptions.filter(s=>s.status==='active'),overdue=invoices.filter(i=>['open','uncollectible'].includes(i.status))
 const total=(currency:string)=>active.filter(s=>s.currency.toUpperCase()===currency).reduce((a,s)=>a+s.amount_minor/(s.billing_interval==='year'?12:1),0)
 const tabs=[['overview','Overview'],['subscriptions','Subscriptions'],['invoices','Invoices'],['company-finances','Company finances'],['accounting','Accounting']]
 return <section className="stage-page billing-page">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Billing</h1></div><button className="secondary" disabled={busy} onClick={()=>{setBusy(true);setRefresh(n=>n+1)}}>{busy?'Refreshing…':'Refresh'}</button></div>
  <Notice error={error} notice=""/>
  <nav className="billing-nav" aria-label="Billing sections">{tabs.map(([key,label])=><button key={key} className={view===key?'active':''} aria-current={view===key?'page':undefined} onClick={()=>{setView(key);setSearchParams(key==='overview'?{}:{tab:key});setStatus('all');setSelected('')}}>{label}</button>)}</nav>
  {view==='accounting'?<GeneralLedger role={role}/>:view==='company-finances'?<FinanceWorkspace role={role} initialTab={financeTab}/>:<>
  {!error&&view==='overview'&&<><div className="billing-kpis"><article><span>Monthly recurring revenue</span><strong>{money(total('GBP'),'GBP')}</strong><small>GBP · {active.filter(s=>s.currency.toUpperCase()==='GBP').length} active</small></article><article><span>Monthly recurring revenue</span><strong>{money(total('USD'),'USD')}</strong><small>USD · {active.filter(s=>s.currency.toUpperCase()==='USD').length} active</small></article><article><span>Active subscriptions</span><strong>{active.length}</strong><small>Paying customers</small></article><article><span>Outstanding invoices</span><strong>{money(overdue.reduce((a,i)=>a+i.amount_due_minor-i.amount_paid_minor,0),invoices[0]?.currency||'GBP')}</strong><small>{overdue.length} awaiting payment</small></article></div>
  <div className="billing-overview-grid"><section className="card"><header><h2>Subscription activity</h2><button onClick={()=>setView('subscriptions')}>View all</button></header>{subscriptions.length?<div className="billing-mini-list">{subscriptions.slice(0,5).map(s=><div key={s.id}><span>{s.company_name}<small>{s.plan_name}</small></span><b className={'status status-'+s.status}>{billingLabel(s.status)}</b></div>)}</div>:<p className="billing-empty">No subscriptions yet</p>}</section><section className="card"><header><h2>Recent invoices</h2><button onClick={()=>setView('invoices')}>View all</button></header>{invoices.length?<div className="billing-mini-list">{invoices.slice(0,5).map(i=><div key={i.id}><span>{i.company_name}<small>{i.id}</small></span><b>{money(i.amount_due_minor,i.currency)}</b></div>)}</div>:<p className="billing-empty">No invoices yet</p>}</section></div></>}
  {view!=='overview'&&<div className="billing-records card"><div className="billing-toolbar"><div><h2>{view==='subscriptions'?'Subscriptions':'Invoices'}</h2></div><div className="billing-filters"><input aria-label="Search companies" placeholder="Search companies" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option>{(view==='subscriptions'?['active','trialing','past_due','unpaid','canceled','incomplete']:['paid','open','draft','void','uncollectible']).map(s=><option key={s} value={s}>{billingLabel(s)}</option>)}</select></div></div>
  {busy?<p className="billing-empty">Loading…</p>:view==='subscriptions'?(rows.length?<div className="table-wrap"><table><thead><tr><th>Company</th><th>Plan</th><th>Status</th>{finance&&<th>Price</th>}<th>Renewal</th></tr></thead><tbody>{rows.map(s=><tr key={s.id}><td><button className="billing-company" onClick={()=>setSelected(selected===s.id?'':s.id)}>{s.company_name}</button></td><td>{s.plan_name}</td><td><span className={'status status-'+s.status}>{billingLabel(s.status)}</span></td>{finance&&<td>{money(s.amount_minor,s.currency)} / {s.billing_interval==='year'?'year':'month'}</td>}<td>{date(s.current_period_end)}</td></tr>)}</tbody></table></div>:<p className="billing-empty">No subscriptions yet</p>):(bills.length?<div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Company</th><th>Amount</th><th>Status</th><th>Due</th></tr></thead><tbody>{bills.map(i=><tr key={i.id}><td>{i.id}</td><td>{i.company_name}</td><td>{money(i.amount_due_minor,i.currency)}</td><td>{billingLabel(i.status)}</td><td>{date(i.due_at)}</td></tr>)}</tbody></table></div>:<p className="billing-empty">No invoices yet</p>)}</div>}
  </>}
 </section>
}