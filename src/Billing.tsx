import {useCallback,useEffect,useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import {FinanceWorkspace} from './CompanyFinance'
import {GeneralLedger} from './GeneralLedger'
import {BillingSyncStatus} from './BillingSyncStatus'
import {supabase} from './api'
import {date} from './permissions'
import {initials} from './people-utils'
import {billingLabel,followUps,money,monthlyTotals,outstandingTotals,tone,type Invoice,type Subscription} from './billing-records'
import {SidePanel,useReturnToList} from './SidePanel'
import {useVisibleTab} from './useVisibleTab'
import './stage-one.css'
import './today.css'
import './companies.css'
import './people.css'
import './billing-layout.css'
type Sort={key:'company'|'price'|'date';down:boolean}
const tabs=[['overview','Overview'],['subscriptions','Subscriptions'],['invoices','Invoices'],['company-finances','Company finances'],['accounting','Accounting']]
const statuses={subscriptions:['active','trialing','past_due','unpaid','canceled','incomplete'],invoices:['open','paid','draft','void','uncollectible']}
const financeTabs=['overview','expenses','salaries','recurring','register'] as const
const limit=500
async function loadBilling(){try{const {data,error}=await supabase.rpc('console_support_actions',{p_action:'billing_list',p_payload:{}});if(error||!data?.ok||!Array.isArray(data.data?.subscriptions)||!Array.isArray(data.data?.invoices))return null;return data.data as {subscriptions:Subscription[];invoices:Invoice[]}}catch{return null}}
function Status({value}:{value:string}){return <span className={'company-state is-'+tone(value)}>{billingLabel(value)}</span>}
const per=(s:Subscription)=>money(s.amount_minor,s.currency)+(s.billing_interval==='year'?' a year':' a month')
const nextDate=(s:Subscription)=>s.status==='trialing'?s.trial_end:s.current_period_end

export function BillingPage({role}:{role:string}){
 const [params,setParams]=useSearchParams(),asked=params.get('tab')??'',view=tabs.some(([key])=>key===asked)?asked:'overview'
 const financeTab=financeTabs.find(tab=>tab===params.get('finance'))??'overview'
 const tabRow=useVisibleTab<HTMLElement>(view)
 const [records,setRecords]=useState<{subscriptions:Subscription[];invoices:Invoice[]}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[refresh,setRefresh]=useState(0)
 const [search,setSearch]=useState(''),[status,setStatus]=useState('all'),[sort,setSort]=useState<Sort|null>(null),[chosen,setChosen]=useState('')
 /* Support and customer success receive subscriptions without prices, and no invoices. */
 const seesMoney=role==='owner'||role==='finance'
 useEffect(()=>{let live=true;setBusy(true);void loadBilling().then(result=>{if(!live)return;setRecords(result);setError(result?'':'Billing records could not be loaded.');setBusy(false)});return()=>{live=false}},[refresh,role])
 const subscriptions=records?.subscriptions??[],invoices=records?.invoices??[]
 const subscription=view==='subscriptions'?subscriptions.find(s=>s.id===chosen):undefined,invoice=view==='invoices'?invoices.find(i=>i.id===chosen):undefined
 const selected=subscription?.id??invoice?.id??'',{list,remember}=useReturnToList(selected),close=useCallback(()=>setChosen(''),[])
 const show=(tab:string,id='')=>{setParams(tab==='overview'?{}:{tab});setStatus('all');setSearch('');setSort(null);setChosen(id)}
 const open=(id:string)=>{remember(id);setChosen(id)}
 const heading=(key:Sort['key'],label:string)=><th scope="col" aria-sort={sort?.key===key?(sort.down?'descending':'ascending'):undefined}><button onClick={()=>setSort(sort?.key===key?{key,down:!sort.down}:{key,down:key==='price'})}>{label}<span aria-hidden="true">{sort?.key===key?(sort.down?'↓':'↑'):''}</span></button></th>
 const name=(id:string,label:string)=><button className="person-open" data-row={id} aria-current={id===selected||undefined} onClick={()=>open(id)}>{label}</button>

 function Overview(){
  const active=subscriptions.filter(s=>s.status==='active').length,trials=subscriptions.filter(s=>s.status==='trialing').length,monthly=monthlyTotals(subscriptions),owed=outstandingTotals(invoices),due=followUps(subscriptions,invoices,Date.now()),none=!subscriptions.length&&!invoices.length
  if(!records)return <p className="users-message panel">Loading billing…</p>
  return <>
   <div className="billing-kpis">
    {seesMoney&&<article><span>Monthly recurring revenue</span><strong className={active?undefined:'is-missing'}>{active?monthly.map(total=><b key={total}>{total}</b>):'No paid plans yet'}</strong>{active>0&&<small>{monthly.length>1?'Currencies are kept separate':'Yearly plans are spread over 12 months'}</small>}</article>}
    <article><span>Active subscriptions</span><strong>{active}</strong><small>{trials} on trial</small></article>
    {seesMoney&&<article><span>Outstanding invoices</span><strong className={owed.length?undefined:'is-missing'}>{owed.length?owed.map(total=><b key={total}>{total}</b>):'Nothing owed'}</strong>{owed.length>0&&<small>{invoices.filter(i=>['open','uncollectible'].includes(i.status)).length} awaiting payment</small>}</article>}
   </div>
   {none?<div className="panel users-message is-plain"><h2>No subscriptions or invoices yet</h2><p>They appear here when a company pays for a plan.</p></div>:<>
   <section className="panel billing-due" aria-labelledby="due-title"><div className="panel-head"><h2 id="due-title">Payments to follow up</h2></div>{due.length?<ul>{due.slice(0,6).map(item=><li key={item.key}><strong>{item.company}</strong><span>{item.detail}{item.when?' '+date(item.when):''}</span><button className="link-button" aria-label={'Open '+item.company} onClick={()=>show(item.view,item.id)}>Open</button></li>)}</ul>:<p className="panel-note">No failed payments{seesMoney?' or late invoices':''}.</p>}{due.length>6&&<p className="panel-note">{due.length-6} more. Filter the subscriptions or invoices tab to see them.</p>}</section>
   <div className="billing-latest">
    <section className="panel"><div className="panel-head"><h2>Latest subscriptions</h2><button className="link-button" aria-label="View all subscriptions" onClick={()=>show('subscriptions')}>View all</button></div>{subscriptions.length?<ul className="recent">{subscriptions.slice(0,5).map(s=><li key={s.id}><span><strong>{s.company_name}</strong><small>{s.plan_name}</small></span><Status value={s.status}/></li>)}</ul>:<p className="panel-note">No subscriptions yet.</p>}</section>
    {seesMoney&&<section className="panel"><div className="panel-head"><h2>Latest invoices</h2><button className="link-button" aria-label="View all invoices" onClick={()=>show('invoices')}>View all</button></div>{invoices.length?<ul className="recent">{invoices.slice(0,5).map(i=><li key={i.id}><span><strong>{i.company_name}</strong><small>{billingLabel(i.status)}</small></span><b>{money(i.amount_due_minor,i.currency)}</b></li>)}</ul>:<p className="panel-note">No invoices yet.</p>}</section>}
   </div></>}
   <BillingSyncStatus role={role}/>
  </>
 }
 function Records(){
  const isInvoices=view==='invoices',options=statuses[isInvoices?'invoices':'subscriptions'],query=search.trim().toLowerCase()
  const match=(row:{company_name:string;status:string})=>row.company_name.toLowerCase().includes(query)&&(status==='all'||row.status===status)
  const source:(Subscription|Invoice)[]=isInvoices?invoices:subscriptions,found=source.filter(match)
  const price=(row:Subscription|Invoice)=>'due_at' in row?row.amount_due_minor:row.amount_minor/(row.billing_interval==='year'?12:1),when=(row:Subscription|Invoice)=>Date.parse(('due_at' in row?row.due_at:nextDate(row))??'')||0
  const rows=sort?[...found].sort((a,b)=>(sort.key==='company'?a.company_name.localeCompare(b.company_name):sort.key==='price'?a.currency.localeCompare(b.currency)||price(a)-price(b):when(a)-when(b))*(sort.down?-1:1)):found
  const label=isInvoices?'invoices':'subscriptions'
  return <div className={'users-layout'+(selected?' has-person':'')}><div className="users-main"><div className="users-list" ref={list}>
   <div className="users-tools"><label className="sr-only" htmlFor="billing-search">Search companies</label><input id="billing-search" type="search" placeholder="Company name" value={search} onChange={e=>setSearch(e.target.value)}/><label className="sr-only" htmlFor="billing-status">Status</label><select id="billing-status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option>{options.map(s=><option key={s} value={s}>{billingLabel(s)} ({source.filter(row=>row.status===s).length})</option>)}</select>{records&&<p className="billing-count" role="status">{rows.length} of {source.length}{source.length>=limit?' latest':''}</p>}</div>
   {!records?<p className="users-message">Loading {label}…</p>:isInvoices&&!seesMoney?<div className="users-message"><h2>Invoices are for owners and finance</h2></div>:!source.length?<div className="users-message"><h2>No {label} yet</h2><p>They appear here when a company pays for a plan.</p></div>:!rows.length?<div className="users-message"><h2>No {label} match these filters</h2><button className="secondary" onClick={()=>{setSearch('');setStatus('all')}}>Clear filters</button></div>
   :<table className="users-table billing-rows"><thead><tr>{heading('company','Company')}<th scope="col">Status</th>{seesMoney&&heading('price',isInvoices?'Amount':'Price')}{heading('date',isInvoices?'Due':'Next date')}</tr></thead><tbody>{rows.map(row=><tr key={row.id} className={row.id===selected?'is-selected':undefined} onClick={e=>{if(!(e.target as HTMLElement).closest('button'))open(row.id)}}><td data-label="Name"><span className="person-name"><span className="person-avatar is-square" aria-hidden="true">{initials(row.company_name)}</span><span>{name(row.id,row.company_name)}{'plan_name' in row&&<span className="person-email">{row.plan_name}</span>}</span></span></td><td data-label="Status"><Status value={row.status}/></td>{seesMoney&&<td data-label="Amount">{'due_at' in row?money(row.amount_due_minor,row.currency):per(row)}</td>}<td data-label="Date">{'due_at' in row?(row.due_at?date(row.due_at):'No due date'):(nextDate(row)?date(nextDate(row)!):'Not set')}</td></tr>)}</tbody></table>}
  </div></div>
  {subscription&&<SidePanel key={subscription.id} title={subscription.company_name} detail={subscription.plan_name} badge={initials(subscription.company_name)} square onClose={close}><dl>
   <div><dt>Status</dt><dd><Status value={subscription.status}/></dd></div>{seesMoney&&<div><dt>Price</dt><dd>{per(subscription)}</dd></div>}
   {subscription.trial_end&&<div><dt>Trial ends</dt><dd>{date(subscription.trial_end)}</dd></div>}{subscription.current_period_end&&<div><dt>{subscription.cancel_at_period_end?'Ends':'Renews'}</dt><dd>{date(subscription.current_period_end)}</dd></div>}
   {seesMoney&&<div><dt>Failed payments</dt><dd className={subscription.failed_payment_count?'is-bad':undefined}>{subscription.failed_payment_count}</dd></div>}{subscription.cancellation_reason&&<div><dt>Reason for leaving</dt><dd>{subscription.cancellation_reason}</dd></div>}
  </dl>{seesMoney&&<section><h3>Invoices</h3>{invoices.some(i=>i.subscription_id===subscription.id)?<ul className="panel-invoices">{invoices.filter(i=>i.subscription_id===subscription.id).slice(0,5).map(i=><li key={i.id}><button className="link-button" onClick={()=>show('invoices',i.id)}>{money(i.amount_due_minor,i.currency)}</button><Status value={i.status}/></li>)}</ul>:<p>None recorded.</p>}</section>}</SidePanel>}
  {invoice&&<SidePanel key={invoice.id} title={invoice.company_name} detail={'Invoice '+invoice.id} badge={initials(invoice.company_name)} square onClose={close}><dl>
   <div><dt>Status</dt><dd><Status value={invoice.status}/></dd></div><div><dt>Amount</dt><dd>{money(invoice.amount_due_minor,invoice.currency)}</dd></div><div><dt>Paid so far</dt><dd>{money(invoice.amount_paid_minor,invoice.currency)}</dd></div>
   <div><dt>Due</dt><dd>{invoice.due_at?date(invoice.due_at):'No due date'}</dd></div>{invoice.paid_at&&<div><dt>Paid on</dt><dd>{date(invoice.paid_at)}</dd></div>}
  </dl>{invoice.hosted_invoice_url?.startsWith('https://')&&<section><a className="panel-link" href={invoice.hosted_invoice_url} target="_blank" rel="noopener noreferrer">Open invoice in Stripe</a></section>}</SidePanel>}
  </div>
 }
 return <section className="stage-page billing-page">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Billing</h1></div>{view!=='accounting'&&view!=='company-finances'&&<button className="secondary" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>{busy?'Refreshing…':'Refresh'}</button>}</div>
  <nav ref={tabRow} className="billing-nav" aria-label="Billing sections">{tabs.filter(([key])=>key!=='invoices'||seesMoney).map(([key,label])=><button key={key} aria-current={view===key?'page':undefined} onClick={()=>show(key)}>{label}</button>)}</nav>
  {view==='accounting'?<GeneralLedger role={role}/>:view==='company-finances'?<FinanceWorkspace role={role} initialTab={financeTab}/>
  :error?<div className="panel users-message is-plain"><h2 role="alert">{error}</h2><button className="secondary" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Retry</button></div>
  :view==='overview'?Overview():Records()}
 </section>
}
