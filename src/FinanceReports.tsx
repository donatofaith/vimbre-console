import {useEffect,useRef,useState}from 'react'
import {LineChart,ReportHeading,ReportState,money,percent,report,useReport}from './reporting'
import {Link} from 'react-router-dom'
import {OperatingCostSnapshot} from './OperatingCostSnapshot'
import {date} from './permissions'
import './today.css'
import './billing-layout.css'
import './company-finance.css'
export type FinanceInput={month:string;cash_minor?:number|null;spend_minor?:number|null;direct_cost_minor?:number|null;marketing_minor?:number|null;usd_to_gbp?:number|null;fx_date?:string|null;version:number}
type Money={snapshot_day:string;billing_ready:boolean;history_ready:boolean;mrr:number|null;arr:number|null;paying_companies:number|null;average_company:number|null;new_billing:number|null;upgrades:number|null;downgrades:number|null;lost_billing:number|null;companies_lost:number|null;churn_percent:number|null;retention_percent:number|null;growth_percent:number|null;margin_percent:number|null;trial_to_paid_percent:number|null;runway_months:number|null;other_currency_companies:number;input:FinanceInput;history:{day:string;mrr:number|null}[]}
export function FinanceForm({initial,saved}:{initial:FinanceInput;saved:()=>void}){const [input,setInput]=useState(initial),[values,setValues]=useState<Record<string,string>>({}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);const pending=useRef(false);useEffect(()=>setInput(v=>v.month===initial.month?initial:v),[initial]);useEffect(()=>{const out:Record<string,string>={};for(const k of ['cash_minor','spend_minor','direct_cost_minor','marketing_minor'])out[k]=input[k as keyof FinanceInput]==null?'':String(Number(input[k as keyof FinanceInput])/100);out.usd_to_gbp=input.usd_to_gbp==null?'':String(input.usd_to_gbp);out.fx_date=input.fx_date||'';setValues(out)},[input]);async function loadMonth(month:string){setBusy(true);try{setInput(await report<FinanceInput>('finance_input',{month:month+'-01'}));setError('')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}async function save(e:React.FormEvent){e.preventDefault();if(pending.current)return;pending.current=true;setBusy(true);setError('');setNotice('');try{const payload:Record<string,unknown>={month:input.month,version:input.version,usd_to_gbp:values.usd_to_gbp,fx_date:values.fx_date};for(const k of ['cash_minor','spend_minor','direct_cost_minor','marketing_minor'])payload[k]=values[k]===''?'':Math.round(Number(values[k])*100);setInput(await report<FinanceInput>('save_finance',payload));setNotice('Finance inputs saved.');saved()}catch(e){setError((e as Error).message)}finally{pending.current=false;setBusy(false)}}return <div className="finance-inputs"><h2>Monthly finance inputs</h2><p>Leave unknown amounts blank. Enter 0 only when you are sure it is zero.</p><form className="report-form" onSubmit={e=>void save(e)}><label>Month<input type="month" value={input.month.slice(0,7)} disabled={busy} onChange={e=>void loadMonth(e.target.value)}/></label>{[['cash_minor','Cash balance in GBP'],['spend_minor','Total cash spending in GBP'],['direct_cost_minor','Other direct costs in GBP'],['marketing_minor','Marketing spend in GBP'],['usd_to_gbp','GBP for 1 USD']].map(([k,l])=><label key={k}>{l}<input type="number" min="0" step={k==='usd_to_gbp'?'0.000001':'0.01'} value={values[k]??''} disabled={busy} onChange={e=>setValues(v=>({...v,[k]:e.target.value}))}/></label>)}<label>Exchange rate date<input type="date" value={values.fx_date??''} disabled={busy} onChange={e=>setValues(v=>({...v,fx_date:e.target.value}))}/></label><button className="primary" disabled={busy}>Save finance inputs</button>{error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}</form></div>}
export function MoneyReport(){
 const {data,error,loading,refresh}=useReport<Money>('money')
 const [tab,setTab]=useState<'overview'|'performance'|'costs'|'sources'>('overview')
 const hasBilling=Boolean(data?.billing_ready)
 const hasHistory=Boolean(data?.history_ready)
 const hasMargin=typeof data?.margin_percent==='number'
 const hasRunway=typeof data?.runway_months==='number'
 const hasConversion=typeof data?.trial_to_paid_percent==='number'
 type Figure=[name:string,value:string|null]
 const amount=(value:number|null|undefined,ready:boolean)=>ready&&value!=null?money(value):null
 const share=(value:number|null|undefined,ready:boolean)=>ready&&value!=null?percent(value):null
 const compared=hasBilling&&hasHistory
 const headline:Figure[]=[
  ['Monthly recurring revenue',amount(data?.mrr,hasBilling)],
  ['Yearly at this rate',amount(data?.arr,hasBilling)],
  ['Paying companies',hasBilling?String(data?.paying_companies??0):null],
  ['Average per paying company',amount(data?.average_company,hasBilling)]
 ]
 const movement:Figure[]=[
  ['New billing',amount(data?.new_billing,compared)],
  ['Gained from upgrades',amount(data?.upgrades,compared)],
  ['Lost to downgrades',amount(data?.downgrades,compared)],
  ['Lost from cancellations',amount(data?.lost_billing,compared)]
 ]
 const rates:Figure[]=[
  ['Growth',share(data?.growth_percent,compared)],
  ['Billing kept',share(data?.retention_percent,compared)],
  ['Companies lost',compared?String(data?.companies_lost??0):null],
  ['Share of companies lost',share(data?.churn_percent,compared)],
  ['Trials that became paid',share(data?.trial_to_paid_percent,true)]
 ]
 const strip=(items:Figure[])=><dl className="panel key-numbers">{items.map(([name,value])=><div key={name}><dt>{name}</dt><dd className={value===null?'is-missing':undefined}>{value??'Not yet'}</dd></div>)}</dl>
 const listed=(title:string,items:Figure[])=><section className="panel"><div className="panel-head"><h2>{title}</h2></div><dl className="figure-list">{items.map(([name,value])=><div key={name}><dt>{name}</dt><dd className={value===null?'is-missing':undefined}>{value??'Not yet'}</dd></div>)}</dl></section>
 return <section className="report-page finance-money-report">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Money</h1><p>{data?(hasBilling?'Stripe billing recorded':'No paid subscriptions yet')+', '+date(data.snapshot_day)+'. Pounds, before VAT.':'Revenue, growth and costs'}</p></div><button className="secondary" disabled={loading} onClick={refresh}>{loading?'Refreshing…':'Refresh'}</button></div>
  <nav className="finance-report-tabs" aria-label="Money report sections">
   {([['overview','Overview'],['performance','Performance'],['costs','Costs and cash'],['sources','Data sources']] as const).map(([id,label])=><button type="button" key={id} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{label}</button>)}
  </nav>
  <ReportState error={error} loading={loading}/>
  {data&&!loading&&!error&&<>
   {tab==='overview'&&<>
    {!hasBilling&&<p className="report-hint">Revenue appears here when the first payment comes through Stripe. "Not yet" means there is nothing to report, not zero.</p>}
    {strip(headline)}
    <section className="panel">
     <div className="panel-head"><h2>Monthly billing over time</h2><Link to="/billing?tab=subscriptions">View subscriptions</Link></div>
     <div className="panel-body"><LineChart series={data.history.map(h=>({label:h.day,value:h.mrr===null?null:Number(h.mrr)}))} label="Monthly recurring billing in pounds, by date"/></div>
    </section>
   </>}
   {tab==='performance'&&<>
    {!compared&&<p className="report-hint">These compare this month with the end of last month, so they start once a full month of billing is recorded.</p>}
    <div className="billing-latest">{listed('Billing this month',movement)}{listed('Growth and loss',rates)}</div>
   </>}
   {tab==='costs'&&<>
    {strip([
     ['Margin after AI and direct costs',hasMargin?percent(data.margin_percent):null],
     ['Cash will last',hasRunway?Number(data.runway_months).toFixed(1)+' months':null],
     ['Trials that became paid',hasConversion?percent(data.trial_to_paid_percent):null]
    ])}
    {(!hasMargin||!hasRunway)&&<p className="report-hint">{[!hasMargin&&'Margin needs billing, direct costs and an exchange rate.',!hasRunway&&'How long cash will last needs a cash balance and three months of spending.'].filter(Boolean).join(' ')}</p>}
    <OperatingCostSnapshot month={data.input.month}/>
    <details className="panel fold"><summary>Additional monthly cash and forecasting inputs</summary><div className="fold-body"><FinanceForm initial={data.input} saved={refresh}/></div></details>
   </>}
   {tab==='sources'&&<section className="panel">
    <div className="panel-head"><h2>Where these figures come from</h2></div>
    <dl className="finance-source-list">
     <div><dt>Stripe subscriptions</dt><dd>{hasBilling?'Included':'No paid subscriptions recorded yet'}</dd></div>
     <div><dt>End of last month</dt><dd>{hasHistory?'Recorded':'Not recorded yet'}</dd></div>
     <div><dt>Other currencies</dt><dd>{data.other_currency_companies>0?data.other_currency_companies+' companies pay in another currency and are left out of the pound totals':'None'}</dd></div>
     <div><dt>Expenses and salaries</dt><dd>Kept in Company finances. They are not mixed with Stripe revenue. <Link to="/billing?tab=company-finances&finance=register">View cost register</Link></dd></div>
     <div><dt>Margin</dt><dd>{hasMargin?'Available':'Needs billing, direct costs and an exchange rate'}</dd></div>
     <div><dt>How long cash will last</dt><dd>{hasRunway?'Available':'Needs a cash balance and three months of spending'}</dd></div>
     <div><dt>Complimentary plans</dt><dd>Not counted as revenue</dd></div>
    </dl>
   </section>}
  </>}
 </section>
}
export type Scenario={scenario:string;new_companies:number;churn_percent:number;average_minor:number;upgrade_percent:number;upgrade_minor:number;version:number}
export function projectForecast(mrr:number,companies:number,s:Scenario){const out=[mrr];let n=companies,v=mrr;for(let i=0;i<12;i++){const retained=n*(1-s.churn_percent/100);v=v*(1-s.churn_percent/100)+s.new_companies*s.average_minor+retained*s.upgrade_percent/100*s.upgrade_minor;n=retained+s.new_companies;out.push(v)}return out}
export function ForecastReport(){const {data,error,loading,refresh}=useReport<{baseline:Money;scenarios:Scenario[]}>('forecast');const [selected,setSelected]=useState('expected'),[values,setValues]=useState<Record<string,string>>({}),[version,setVersion]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failure,setFailure]=useState('');const pending=useRef(false);useEffect(()=>{const s=data?.scenarios.find(x=>x.scenario===selected);setVersion(s?.version??0);setValues({new_companies:s?String(s.new_companies):'',churn_percent:s?String(s.churn_percent):'',average_minor:s?String(s.average_minor/100):'',upgrade_percent:s?String(s.upgrade_percent):'',upgrade_minor:s?String(s.upgrade_minor/100):''})},[data,selected]);async function save(e:React.FormEvent){e.preventDefault();if(pending.current)return;pending.current=true;setBusy(true);setFailure('');try{await report('save_forecast',{scenario:selected,version,...Object.fromEntries(Object.entries(values).map(([k,v])=>[k,k.endsWith('_minor')?Math.round(Number(v)*100):Number(v)]))});setNotice('Scenario saved.');refresh()}catch(e){setFailure((e as Error).message)}finally{pending.current=false;setBusy(false)}}const scenario=data?.scenarios.find(x=>x.scenario===selected),projection=data?.baseline.billing_ready&&scenario?projectForecast(Number(data.baseline.mrr),Number(data.baseline.paying_companies),scenario):null;return <section className="report-page"><ReportHeading title="Forecast" refresh={refresh}/><ReportState error={error} loading={loading}/>{data&&!loading&&!error&&<><p className="report-note">Projection, not a promise. All amounts are in GBP.</p><div className="card"><form className="report-form" onSubmit={e=>void save(e)}><div className="field"><label htmlFor="forecast-scenario">Scenario</label><select id="forecast-scenario" value={selected} onChange={e=>{setSelected(e.target.value);setNotice('')}}><option value="cautious">Cautious</option><option value="expected">Expected</option><option value="ambitious">Ambitious</option></select></div>{[['new_companies','New paying companies per month'],['churn_percent','Companies lost each month (%)'],['average_minor','Average new monthly bill in GBP'],['upgrade_percent','Retained companies upgrading each month (%)'],['upgrade_minor','Extra monthly billing per upgrade in GBP']].map(([k,l])=><label key={k}>{l}<input type="number" min="0" max={k.endsWith('percent')?100:undefined} step="0.01" required disabled={busy} value={values[k]??''} onChange={e=>setValues(v=>({...v,[k]:e.target.value}))}/></label>)}<button className="primary" disabled={busy}>Save scenario</button>{notice&&<p role="status">{notice}</p>}{failure&&<p className="error" role="alert">{failure}</p>}</form></div><p className="muted">Assumptions are entered by hand until three complete months of billing history are available. Upgrade amounts are explicit so a larger plan price is never guessed.</p>{projection?<div className="card"><h2>{selected[0].toUpperCase()+selected.slice(1)} scenario</h2><LineChart series={projection.map((v,i)=>({label:i?'Month '+i:'Current',value:v}))} label="Projected monthly billing in GBP" projection/><div className="table-wrap"><table><thead><tr><th>Month</th><th>Monthly billing</th></tr></thead><tbody>{projection.map((v,i)=><tr key={i}><td data-label="Month">{i?'Month '+i:'Current baseline'}</td><td data-label="Monthly billing">{money(v)}</td></tr>)}</tbody></table></div><p>{scenario?.new_companies} new companies per month · {scenario?.churn_percent}% monthly company loss · {money(scenario?.average_minor)} average new bill · {scenario?.upgrade_percent}% upgrading by {money(scenario?.upgrade_minor)} each month.</p></div>:<div className="card"><p>{data.baseline.billing_ready?'Save assumptions to calculate this scenario.':'A verified billing baseline is needed to calculate a forecast.'}</p></div>}</>}</section>}

export function FinanceSettings(){const {data,error,loading,refresh}=useReport<Money>('money');return <section className="report-page"><ReportHeading title="Finance inputs" refresh={refresh}/><ReportState error={error} loading={loading}/>{data&&!error&&<div className="card"><FinanceForm initial={data.input} saved={refresh}/></div>}</section>}
