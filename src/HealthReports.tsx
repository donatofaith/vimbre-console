import {InvestorAICosts}from './InvestorAICosts'
import {ReportHeading,ReportState,ratio,snapshot,useReport}from './reporting'
import {useState}from 'react'

type HealthCompany={
 company_id:string;company_name:string;access_plan:string|null;access_status:string|null;stripe_status:string|null;
 seats:number;seat_limit:number|null;active_people:number;decisions:number;context_added:number;roles_filled:number;
 on_time:number;due_tasks:number;role_views:number;capture_kept:number;capture_reviewed:number;
 onboarding_steps:number;health:string|null
}
type Health={
 snapshot:string;health_confirmed:boolean;onboarding_confirmed:boolean;rows:HealthCompany[];
 cohorts:({cohort:string}&Record<string,number|string>)[]
}
const readable=(value:string|null)=>value?.replaceAll('_',' ')??'Not recorded'
const labelFor=(row:HealthCompany,confirmed:boolean)=>confirmed?row.health??'Not assessed':'Pending'
const started=(row:HealthCompany,confirmed:boolean)=>confirmed?(row.onboarding_steps===5?'Started':row.onboarding_steps+' of 5 steps'):'Pending'

function HealthCompanyCard({row,healthConfirmed,onboardingConfirmed}:{row:HealthCompany;healthConfirmed:boolean;onboardingConfirmed:boolean}){
 return <details className="health-company-card">
  <summary className="health-company-summary">
   <strong className="health-company-name">{row.company_name}</strong>
   <span className="health-company-plan">{row.access_plan??'Plan not recorded'} <span aria-hidden="true">·</span> {readable(row.access_status)}</span>
   <span className="health-company-active">{row.active_people} active in 7 days · {row.seats} of {row.seat_limit??'—'} seats used</span>
   <span className="health-company-expand" aria-hidden="true">Details</span>
  </summary>
  <dl className="health-company-facts">
   <div><dt>Stripe subscription</dt><dd>{readable(row.stripe_status)}</dd></div>
   {healthConfirmed&&<div><dt>Activity health</dt><dd>{labelFor(row,true)}</dd></div>}
   <div><dt>Decisions logged</dt><dd>{row.decisions}</dd></div>
   <div><dt>Added to context</dt><dd>{row.context_added}</dd></div>
   <div><dt>Roles filled</dt><dd>{row.roles_filled} of {row.seats}</dd></div>
   <div><dt>Timed tasks on time</dt><dd>{ratio(row.on_time,row.due_tasks)}</dd></div>
   <div><dt>Role cover views</dt><dd>{row.role_views}</dd></div>
   <div><dt>Capture drafts kept</dt><dd>{ratio(row.capture_kept,row.capture_reviewed)}</dd></div>
   {onboardingConfirmed&&<div><dt>Getting started</dt><dd>{started(row,true)}</dd></div>}
  </dl>
 </details>
}

export function HealthReport(){
 const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0)
 const {data,error,loading,refresh}=useReport<Health>('health',{search:query,page})
 const companies=data?.rows.slice(0,50)??[]
 return <section className="report-page health-report">
  <ReportHeading title="Company health" refresh={refresh}/>
  <p className="muted health-report-intro">Understand how workspaces use Vimbre. Access plans and Stripe subscriptions are shown separately from activity health.</p>
  <form className="search health-search" onSubmit={e=>{e.preventDefault();setQuery(search.trim());setPage(0)}}>
   <label className="sr-only" htmlFor="health-search">Search company health</label>
   <input id="health-search" value={search} maxLength={80} placeholder="Search by company" onChange={e=>setSearch(e.target.value)}/>
   <button className="secondary">Search</button>
  </form>
  <ReportState error={error} loading={loading}/>
  {data&&!loading&&!error&&<>
   <div className="health-context">
    <span>Snapshot {snapshot(data.snapshot)} · 7-day activity / 30-day work totals</span>
    <strong>{companies.length} {companies.length===1?'company':'companies'} on this page</strong>
   </div>
   {!data.health_confirmed&&<p className="health-context-note">Activity health ratings are pending Owner approval of the scoring rules. Recorded activity is still available.</p>}
   {companies.length?<div className="card health-company-workspace">
    <div className="health-workspace-heading"><h2>Company activity</h2><small>Open a company on mobile for detailed metrics</small></div>
    <div className="health-mobile-list">
     {companies.map(row=><HealthCompanyCard key={row.company_id} row={row} healthConfirmed={data.health_confirmed} onboardingConfirmed={data.onboarding_confirmed}/>)}
    </div>
    <div className="health-table-scroll table-wrap">
     <table><thead><tr>{['Company','Access plan','Access status','Stripe','Health','Active people','Seats used','Decisions','Added to context','Roles filled','Tasks on time','Cover views','Capture kept'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{companies.map(row=><tr key={row.company_id}>
       <td data-label="Company"><strong>{row.company_name}</strong></td>
       <td data-label="Access plan">{row.access_plan??'Not recorded'}</td>
       <td data-label="Access status">{readable(row.access_status)}</td>
       <td data-label="Stripe">{readable(row.stripe_status)}</td>
       <td data-label="Health">{labelFor(row,data.health_confirmed)}</td>
       <td data-label="Active people">{row.active_people}</td>
       <td data-label="Seats used">{row.seats} / {row.seat_limit??'Not recorded'}</td>
       <td data-label="Decisions">{row.decisions}</td>
       <td data-label="Added to context">{row.context_added}</td>
       <td data-label="Roles filled">{row.roles_filled} / {row.seats}</td>
       <td data-label="Tasks on time">{ratio(row.on_time,row.due_tasks)}</td>
       <td data-label="Cover views">{row.role_views}</td>
       <td data-label="Capture kept">{ratio(row.capture_kept,row.capture_reviewed)}</td>
      </tr>)}</tbody>
     </table>
    </div>
   </div>:<div className="card"><h2>No matching companies</h2><p>Try a different search term.</p></div>}
   {(page>0||data.rows.length>50)&&<nav className="pagination" aria-label="Company health pages">
    <button className="secondary" disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button className="secondary" disabled={data.rows.length<=50} onClick={()=>setPage(p=>p+1)}>Next</button>
   </nav>}
   <details className="card health-methodology"><summary>How to read these numbers</summary>
    <p>Access plan shows features granted to a company, including complimentary access. Stripe subscription shows a separately verified billing record, not a company's feature entitlement.</p>
    <p>Role cover views count another person's visits to a role record. Tasks without due times are excluded from on-time percentages. Health and onboarding labels appear only after their scoring rules are approved.</p>
   </details>
   <div className="card health-cohorts"><h2>Activity by signup month</h2>
    {data.cohorts.length?<div className="table-wrap"><table><thead><tr><th>Signup month</th><th>After 4 weeks</th><th>After 8 weeks</th><th>After 12 weeks</th></tr></thead>
    <tbody>{data.cohorts.map(c=><tr key={c.cohort}><td data-label="Signup month">{c.cohort}</td>{[4,8,12].map(w=><td key={w} data-label={'After '+w+' weeks'}>{ratio(Number(c['active_'+w]),Number(c['observed_'+w]))}<small>{c['observed_'+w]} observed of {c['eligible_'+w]} eligible</small></td>)}</tr>)}</tbody></table></div>:<p>No signup months recorded.</p>}
   </div>
  </>}
 </section>
}

type AI={snapshot:string;currency:string;companies:{company_name:string;task:string;calls:number;failed:number;pending:number;fallback_calls:number;input_tokens:number|null;output_tokens:number|null;cost_usd:number;estimated:number;billing_share_percent:number|null}[];models:{model_name:string;calls:number;input_tokens:number|null;output_tokens:number|null;cost_usd:number;estimated:number}[]}
const usd=(v:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'USD',maximumFractionDigits:4}).format(v)
export function AICostReport(){const {data,error,loading,refresh}=useReport<AI>('ai_costs');return <section className="report-page"><ReportHeading title="AI costs" refresh={refresh}/><ReportState error={error} loading={loading}/>{data&&!loading&&!error&&<><p className="muted">Month to date · Snapshot {snapshot(data.snapshot)} · All AI costs are in USD.</p><div className="metrics">{[['Customer AI spend',usd(data.companies.reduce((n,r)=>n+Number(r.cost_usd),0))],['Requests',data.companies.reduce((n,r)=>n+r.calls,0)],['Failed requests',data.companies.reduce((n,r)=>n+r.failed,0)],['Fallback requests',data.companies.reduce((n,r)=>n+r.fallback_calls,0)]].map(([label,value])=><article className="card" key={label}><h2>{label}</h2><strong className="metric">{value}</strong></article>)}</div><div className="card table-wrap"><h2>By company and task</h2>{data.companies.length?<table><thead><tr>{['Company','Task','Requests','Failed','Pending','Fallbacks','Tokens in','Tokens out','Cost in USD','Estimated costs','Share of monthly billing'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{data.companies.map((r,i)=><tr key={i}><td data-label="Company">{r.company_name}</td><td data-label="Task">{r.task.replaceAll('_',' ')}</td><td data-label="Requests">{r.calls}</td><td data-label="Failed">{r.failed}</td><td data-label="Pending">{r.pending}</td><td data-label="Fallbacks">{r.fallback_calls}</td><td data-label="Tokens in">{r.input_tokens??'Not recorded'}</td><td data-label="Tokens out">{r.output_tokens??'Not recorded'}</td><td data-label="Cost in USD">{usd(r.cost_usd)}</td><td data-label="Estimated costs">{r.estimated}</td><td data-label="Share of monthly billing">{r.billing_share_percent===null?'Exchange rate or billing unavailable':Number(r.billing_share_percent).toFixed(1)+'%'}</td></tr>)}</tbody></table>:<p>No AI requests recorded this month.</p>}</div><div className="card table-wrap"><h2>By model</h2>{data.models.length?<table><thead><tr><th>Model</th><th>Provider calls</th><th>Tokens in</th><th>Tokens out</th><th>Cost in USD</th><th>Estimated costs</th></tr></thead><tbody>{data.models.map(r=><tr key={r.model_name}><td data-label="Model">{r.model_name}</td><td data-label="Provider calls">{r.calls}</td><td data-label="Tokens in">{r.input_tokens??'Not recorded'}</td><td data-label="Tokens out">{r.output_tokens??'Not recorded'}</td><td data-label="Cost in USD">{usd(r.cost_usd)}</td><td data-label="Estimated costs">{r.estimated}</td></tr>)}</tbody></table>:<p>No completed provider calls recorded.</p>}</div><p className="muted">Estimated costs include calls with unreported token usage. Pending reservations are excluded from spend. Billing shares require a dated USD to GBP rate entered by Finance or the Owner.</p><InvestorAICosts/></>}</section>}
