import {useEffect,useRef,useState}from 'react'
import {LineChart,ReportHeading,ReportState,money,percent,report,useReport}from './reporting'
import {Link} from 'react-router-dom'
import {OperatingCostSnapshot} from './OperatingCostSnapshot'
export type FinanceInput={month:string;cash_minor?:number|null;spend_minor?:number|null;direct_cost_minor?:number|null;marketing_minor?:number|null;usd_to_gbp?:number|null;fx_date?:string|null;version:number}
type Money={snapshot_day:string;billing_ready:boolean;history_ready:boolean;mrr:number|null;arr:number|null;paying_companies:number|null;average_company:number|null;new_billing:number|null;upgrades:number|null;downgrades:number|null;lost_billing:number|null;companies_lost:number|null;churn_percent:number|null;retention_percent:number|null;growth_percent:number|null;margin_percent:number|null;trial_to_paid_percent:number|null;runway_months:number|null;other_currency_companies:number;input:FinanceInput;history:{day:string;mrr:number|null}[]}
export function FinanceForm({initial,saved}:{initial:FinanceInput;saved:()=>void}){const [input,setInput]=useState(initial),[values,setValues]=useState<Record<string,string>>({}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);const pending=useRef(false);useEffect(()=>setInput(v=>v.month===initial.month?initial:v),[initial]);useEffect(()=>{const out:Record<string,string>={};for(const k of ['cash_minor','spend_minor','direct_cost_minor','marketing_minor'])out[k]=input[k as keyof FinanceInput]==null?'':String(Number(input[k as keyof FinanceInput])/100);out.usd_to_gbp=input.usd_to_gbp==null?'':String(input.usd_to_gbp);out.fx_date=input.fx_date||'';setValues(out)},[input]);async function loadMonth(month:string){setBusy(true);try{setInput(await report<FinanceInput>('finance_input',{month:month+'-01'}));setError('')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}async function save(e:React.FormEvent){e.preventDefault();if(pending.current)return;pending.current=true;setBusy(true);setError('');setNotice('');try{const payload:Record<string,unknown>={month:input.month,version:input.version,usd_to_gbp:values.usd_to_gbp,fx_date:values.fx_date};for(const k of ['cash_minor','spend_minor','direct_cost_minor','marketing_minor'])payload[k]=values[k]===''?'':Math.round(Number(values[k])*100);setInput(await report<FinanceInput>('save_finance',payload));setNotice('Finance inputs saved.');saved()}catch(e){setError((e as Error).message)}finally{pending.current=false;setBusy(false)}}return <div className="card"><h2>Monthly finance inputs</h2><p>Entered by hand. Leave unknown amounts blank. Enter 0 only when the amount is confirmed as zero.</p><form className="report-form" onSubmit={e=>void save(e)}><label>Month<input type="month" value={input.month.slice(0,7)} disabled={busy} onChange={e=>void loadMonth(e.target.value)}/></label>{[['cash_minor','Cash balance in GBP'],['spend_minor','Total cash spending in GBP'],['direct_cost_minor','Other direct costs in GBP'],['marketing_minor','Marketing spend in GBP'],['usd_to_gbp','GBP for 1 USD']].map(([k,l])=><label key={k}>{l}<input type="number" min="0" step={k==='usd_to_gbp'?'0.000001':'0.01'} value={values[k]??''} disabled={busy} onChange={e=>setValues(v=>({...v,[k]:e.target.value}))}/></label>)}<label>Exchange rate date<input type="date" value={values.fx_date??''} disabled={busy} onChange={e=>setValues(v=>({...v,fx_date:e.target.value}))}/></label><button className="primary" disabled={busy}>Save finance inputs</button>{error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}</form></div>}
export function MoneyReport(){
 const {data,error,loading,refresh}=useReport<Money>('money')
 const [tab,setTab]=useState<'overview'|'performance'|'costs'|'sources'>('overview')
 const hasBilling=Boolean(data?.billing_ready)
 const hasHistory=Boolean(data?.history_ready)
 const hasMargin=typeof data?.margin_percent==='number'
 const hasRunway=typeof data?.runway_months==='number'
 const hasConversion=typeof data?.trial_to_paid_percent==='number'
 const numeric=(value:number|null,required:boolean)=>required?money(value):'—'
 const metricCards=[
  ['Monthly recurring revenue',numeric(data?.mrr??null,hasBilling)],
  ['Annual run rate',numeric(data?.arr??null,hasBilling)],
  ['Paying companies',hasBilling?String(data?.paying_companies??0):'—'],
  ['Average per paying company',numeric(data?.average_company??null,hasBilling)]
 ]
 const performance=[
  ['New recurring billing',numeric(data?.new_billing??null,hasBilling&&hasHistory)],
  ['Revenue from upgrades',numeric(data?.upgrades??null,hasBilling&&hasHistory)],
  ['Revenue lost to downgrades',numeric(data?.downgrades??null,hasBilling&&hasHistory)],
  ['Lost recurring billing',numeric(data?.lost_billing??null,hasBilling&&hasHistory)],
  ['Companies lost',hasBilling&&hasHistory?String(data?.companies_lost??0):'—'],
  ['Company churn',hasBilling&&hasHistory?percent(data?.churn_percent):'—'],
  ['Billing retention',hasBilling&&hasHistory?percent(data?.retention_percent):'—'],
  ['Monthly growth',hasBilling&&hasHistory?percent(data?.growth_percent):'—'],
  ['Trial-to-paid conversion',data?.trial_to_paid_percent!=null?percent(data.trial_to_paid_percent):'—']
 ]
 const renderMetrics=(items:string[][])=><div className="metrics finance-report-metrics">
  {items.map(([name,value])=><article className="card" key={name}><h2>{name}</h2><strong className="metric" aria-label={value==='—'?'Not yet available':undefined}>{value}</strong></article>)}
 </div>
 return <section className="report-page finance-money-report">
  <ReportHeading title="Money" refresh={refresh}/>
  <p className="muted finance-report-intro">Verified recurring revenue, financial performance and the business costs you record. All GBP amounts exclude VAT.</p>
  <ReportState error={error} loading={loading}/>
  {data&&!loading&&!error&&<>
   <div className="finance-summary-bar">
    <div className="finance-summary-main"><span className="finance-summary-indicator" aria-hidden="true"/><span><strong>{hasBilling?'Stripe billing recorded':'No paid subscription revenue recorded'}</strong><small>Snapshot {data.snapshot_day}</small></span></div>
    <button type="button" onClick={()=>setTab('sources')}>View data status</button>
   </div>
   <nav className="finance-report-tabs" aria-label="Money report sections">
    {([['overview','Overview'],['performance','Performance'],['costs','Costs and cash'],['sources','Data sources']] as const).map(([id,label])=><button type="button" key={id} className={tab===id?'active':''} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{label}</button>)}
   </nav>
   {tab==='overview'&&<>
    {!hasBilling&&<p className="finance-availability-note">Revenue will appear when verified live Stripe billing records reach the Console. Dashes mean unavailable data, not zero. <Link to="/billing">View billing</Link></p>}
    {renderMetrics(metricCards)}
    <section className="card finance-report-panel">
     <div className="finance-panel-heading"><div><h2>Recurring billing trend</h2><p>Recorded billing snapshots, not estimates.</p></div><Link to="/billing">View subscriptions</Link></div>
     <LineChart series={data.history.map(h=>({label:h.day,value:h.mrr===null?null:Number(h.mrr)}))} label="Monthly recurring billing in GBP by snapshot date"/>
    </section>
    <div className="finance-links-grid"><Link className="finance-navigation-card" to="/billing"><strong>Billing and invoices</strong><span>Review subscriptions, payments and invoice history</span></Link><button type="button" className="finance-navigation-card" onClick={()=>setTab('costs')}><strong>Operating costs</strong><span>Record cash, spending and exchange-rate inputs</span></button></div>
   </>}
   {tab==='performance'&&<>
    {!hasHistory&&<p className="finance-inline-note">Month-over-month metrics need a verified snapshot from the end of the previous month. Empty values are intentionally not shown as £0.</p>}
    {renderMetrics(performance)}
   </>}
   {tab==='costs'&&<>
    <OperatingCostSnapshot month={data.input.month}/>
    <p className="finance-availability-note">A dash means there isn't enough recorded information to calculate that figure. Margin requires billed revenue, direct costs and exchange rates; runway needs a cash balance and three months of spending; conversion needs completed trials.</p>
    {renderMetrics([
     ['Margin after AI and direct costs',hasMargin?percent(data!.margin_percent):'—'],
     ['Cash runway',hasRunway?Number(data!.runway_months).toFixed(1)+' months':'—'],
     ['Trial-to-paid conversion',hasConversion?percent(data!.trial_to_paid_percent):'—']
    ])}
    <details className="finance-costs-input"><summary className="finance-inputs-heading">Additional monthly cash and forecasting inputs</summary><p className="muted">Only enter separately verified business figures. These inputs are independent of the expense and payroll records shown above.</p><FinanceForm initial={data.input} saved={refresh}/></details>
    <div className="finance-links-grid"><Link className="finance-navigation-card" to="/billing?tab=company-finances"><strong>Company finances</strong><span>Manage expenses, salary payments and recurring costs in Billing</span></Link><button className="finance-navigation-card" type="button" onClick={()=>setTab('sources')}><strong>How calculations work</strong><span>View the required source data and reporting rules</span></button></div>
   </>}
   {tab==='sources'&&<div className="card finance-report-panel">
    <h2>Data sources and completeness</h2>
    <dl className="finance-source-list">
     <div><dt>Stripe subscription revenue</dt><dd>{hasBilling?'Billing records included in the snapshot':'No paid subscriptions recorded in this snapshot; payment events have not been verified'}</dd></div>
     <div><dt>Previous month-end snapshot</dt><dd>{hasHistory?'Available':'No prior verified month-end snapshot yet'}</dd></div>
     <div><dt>Other-currency subscriptions</dt><dd>{data.other_currency_companies>0?data.other_currency_companies+' companies omitted from GBP totals':'None recorded in the latest snapshot'}</dd></div>
     <div><dt>Recorded operating expenses and payroll</dt><dd>Available in Company finances. These records do not automatically become Stripe revenue or posted ledger journals. <Link to="/billing?tab=company-finances&finance=register">View cost register</Link></dd></div>
     <div><dt>Margins</dt><dd>{hasMargin?'Available':'Not calculable yet: revenue, direct costs or currency conversion is missing'}</dd></div>
     <div><dt>Cash runway</dt><dd>{hasRunway?'Available':'No complete three-month spending history and cash balance recorded yet'}</dd></div>
     <div><dt>Complimentary plans</dt><dd>Grant product access but are excluded from paid recurring revenue.</dd></div>
    </dl>
    <p className="muted">The financial reports never treat missing billing events as customer payments. More detailed subscription and invoice records are available in <Link to="/billing">Billing</Link>.</p>
   </div>}
  </>}
 </section>
}
export type Scenario={scenario:string;new_companies:number;churn_percent:number;average_minor:number;upgrade_percent:number;upgrade_minor:number;version:number}
export function projectForecast(mrr:number,companies:number,s:Scenario){const out=[mrr];let n=companies,v=mrr;for(let i=0;i<12;i++){const retained=n*(1-s.churn_percent/100);v=v*(1-s.churn_percent/100)+s.new_companies*s.average_minor+retained*s.upgrade_percent/100*s.upgrade_minor;n=retained+s.new_companies;out.push(v)}return out}
export function ForecastReport(){const {data,error,loading,refresh}=useReport<{baseline:Money;scenarios:Scenario[]}>('forecast');const [selected,setSelected]=useState('expected'),[values,setValues]=useState<Record<string,string>>({}),[version,setVersion]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failure,setFailure]=useState('');const pending=useRef(false);useEffect(()=>{const s=data?.scenarios.find(x=>x.scenario===selected);setVersion(s?.version??0);setValues({new_companies:s?String(s.new_companies):'',churn_percent:s?String(s.churn_percent):'',average_minor:s?String(s.average_minor/100):'',upgrade_percent:s?String(s.upgrade_percent):'',upgrade_minor:s?String(s.upgrade_minor/100):''})},[data,selected]);async function save(e:React.FormEvent){e.preventDefault();if(pending.current)return;pending.current=true;setBusy(true);setFailure('');try{await report('save_forecast',{scenario:selected,version,...Object.fromEntries(Object.entries(values).map(([k,v])=>[k,k.endsWith('_minor')?Math.round(Number(v)*100):Number(v)]))});setNotice('Scenario saved.');refresh()}catch(e){setFailure((e as Error).message)}finally{pending.current=false;setBusy(false)}}const scenario=data?.scenarios.find(x=>x.scenario===selected),projection=data?.baseline.billing_ready&&scenario?projectForecast(Number(data.baseline.mrr),Number(data.baseline.paying_companies),scenario):null;return <section className="report-page"><ReportHeading title="Forecast" refresh={refresh}/><ReportState error={error} loading={loading}/>{data&&!loading&&!error&&<><p className="report-note">Projection, not a promise. All amounts are in GBP.</p><div className="card"><form className="report-form" onSubmit={e=>void save(e)}><div className="field"><label htmlFor="forecast-scenario">Scenario</label><select id="forecast-scenario" value={selected} onChange={e=>{setSelected(e.target.value);setNotice('')}}><option value="cautious">Cautious</option><option value="expected">Expected</option><option value="ambitious">Ambitious</option></select></div>{[['new_companies','New paying companies per month'],['churn_percent','Companies lost each month (%)'],['average_minor','Average new monthly bill in GBP'],['upgrade_percent','Retained companies upgrading each month (%)'],['upgrade_minor','Extra monthly billing per upgrade in GBP']].map(([k,l])=><label key={k}>{l}<input type="number" min="0" max={k.endsWith('percent')?100:undefined} step="0.01" required disabled={busy} value={values[k]??''} onChange={e=>setValues(v=>({...v,[k]:e.target.value}))}/></label>)}<button className="primary" disabled={busy}>Save scenario</button>{notice&&<p role="status">{notice}</p>}{failure&&<p className="error" role="alert">{failure}</p>}</form></div><p className="muted">Assumptions are entered by hand until three complete months of billing history are available. Upgrade amounts are explicit so a larger plan price is never guessed.</p>{projection?<div className="card"><h2>{selected[0].toUpperCase()+selected.slice(1)} scenario</h2><LineChart series={projection.map((v,i)=>({label:i?'Month '+i:'Current',value:v}))} label="Projected monthly billing in GBP" projection/><div className="table-wrap"><table><thead><tr><th>Month</th><th>Monthly billing</th></tr></thead><tbody>{projection.map((v,i)=><tr key={i}><td data-label="Month">{i?'Month '+i:'Current baseline'}</td><td data-label="Monthly billing">{money(v)}</td></tr>)}</tbody></table></div><p>{scenario?.new_companies} new companies per month · {scenario?.churn_percent}% monthly company loss · {money(scenario?.average_minor)} average new bill · {scenario?.upgrade_percent}% upgrading by {money(scenario?.upgrade_minor)} each month.</p></div>:<div className="card"><p>{data.baseline.billing_ready?'Save assumptions to calculate this scenario.':'A verified billing baseline is needed to calculate a forecast.'}</p></div>}</>}</section>}

export function FinanceSettings(){const {data,error,loading,refresh}=useReport<Money>('money');return <section className="report-page"><ReportHeading title="Finance inputs" refresh={refresh}/><ReportState error={error} loading={loading}/>{data&&!error&&<FinanceForm initial={data.input} saved={refresh}/>}</section>}
