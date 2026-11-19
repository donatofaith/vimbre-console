import {useCallback,useEffect,useState} from 'react'
import {supabase,message} from './api'
import './accounting-statements.css'

type AccountRow={code:string;name:string;kind:'asset'|'liability'|'equity'|'revenue'|'expense';amount_minor?:number;balance_minor?:number}
type ReconciliationRow={
 profile_id:string;label:string;statement_lines:number;matched_lines:number;unmatched_lines:number;
 unmatched_statement_net_minor:number;unmatched_ledger_lines:number;unmatched_ledger_net_minor:number
}
type Statements={
 from:string;to:string;currency:'GBP';source:'manual_posted_journals';automatic_stripe_included:false;
 posted_journals_through_date:number;posted_journals_in_period:number;
 profit_and_loss:{accounts:AccountRow[];revenue_minor:number;expenses_minor:number;result_minor:number};
 balance_sheet:{accounts:AccountRow[];assets_minor:number;liabilities_minor:number;equity_minor:number;unclosed_result_minor:number;difference_minor:number;balances:boolean};
 reconciliation:ReconciliationRow[]
}
const pounds=(minor:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(minor/100)
const today=()=>new Date().toISOString().slice(0,10)
const firstOfMonth=()=>today().slice(0,7)+'-01'
function AccountsTable({entries,field}:{entries:AccountRow[];field:'amount_minor'|'balance_minor'}){
 return <div className="table-wrap statement-table"><table>
  <thead><tr><th scope="col">Account</th><th scope="col">GBP</th></tr></thead>
  <tbody>{entries.map(a=><tr key={a.code}><td>{a.code} · {a.name}</td><td>{pounds(a[field]??0)}</td></tr>)}</tbody>
 </table></div>
}
async function fetchStatements(from:string,to:string):Promise<Statements>{
 const {data,error}=await supabase.rpc('console_accounting_statements',{p_from:from,p_to:to})
 if(error||!data?.ok)throw Error(error?.message||message(data?.code||'unavailable'))
 return data.data as Statements
}
export function AccountingStatements({role}:{role:string}){
 const permitted=role==='owner'||role==='finance'
 const [from,setFrom]=useState(firstOfMonth()),[to,setTo]=useState(today())
 const [request,setRequest]=useState({from:firstOfMonth(),to:today()})
 const [data,setData]=useState<Statements|null>(null)
 const [loading,setLoading]=useState(true),[error,setError]=useState('')
 const [section,setSection]=useState<'profit'|'balance'|'reconciliation'>('profit')
 const refresh=useCallback(async()=>{
  setLoading(true);setError('')
  try{setData(await fetchStatements(request.from,request.to))}
  catch(e){setData(null);setError(e instanceof Error?e.message:'Could not load accounting statements.')}
  finally{setLoading(false)}
 },[request])
 useEffect(()=>{if(permitted)void refresh()},[permitted,refresh])
 const hasActivity=Boolean(data&&data.posted_journals_through_date>0)
 const periodHasActivity=Boolean(data&&data.posted_journals_in_period>0)
 function submit(e:React.FormEvent){e.preventDefault();if(from<=to)setRequest({from,to})}
 if(!permitted)return <div className="card"><h3>Accounting access required</h3><p>These reports are available only to Owner and Finance staff.</p></div>
 return <section className="statements-workspace">
  <div className="statements-heading"><div><h3>Accounting statements</h3><p>Read-only reports from your manually posted GBP journals. Stripe transactions, cash balances and invoices are not imported.</p></div><button type="button" className="secondary" disabled={loading} onClick={()=>void refresh()}>Refresh</button></div>
  <form className="card statements-filter" onSubmit={submit}>
   <label>Period start<input type="date" min="2000-01-01" max={today()} value={from} required onChange={e=>setFrom(e.target.value)}/></label>
   <label>Period end<input type="date" min={from} max={today()} value={to} required onChange={e=>setTo(e.target.value)}/></label>
   <button className="primary" disabled={loading||!from||!to||from>to} type="submit">Apply dates</button>
  </form>
  {error&&<p className="error" role="alert">{error}</p>}
  {loading?<p role="status">Calculating statements…</p>:data&&<>
   <div className="statements-status">
    <span>GBP manual ledger</span><strong>{data.posted_journals_through_date} posted through {data.to}</strong>
    <small>{data.posted_journals_in_period} posted in selected period</small>
   </div>
   {!hasActivity&&<div className="card statements-empty">
     <h3>No posted journal entries yet</h3>
     <p>Financial statements cannot show real results until accounting entries have been reviewed and posted. The chart of accounts exists, but it doesn't establish cash, revenue or profit.</p>
   </div>}
   <nav className="statements-tabs" aria-label="Accounting statement sections">
    {([['profit','Profit and loss'],['balance','Balance sheet'],['reconciliation','Reconciliation']] as const).map(([id,label])=>
      <button type="button" key={id} className={section===id?'active':''} aria-current={section===id?'page':undefined} onClick={()=>setSection(id)}>{label}</button>)}
   </nav>
   {section==='profit'&&<div className="card statements-panel">
    <h3>Profit and loss</h3><p>For {data.from} to {data.to}. Only posted journal entries are included.</p>
    {periodHasActivity?<><div className="statements-kpis">
     <article><span>Revenue</span><strong>{pounds(data.profit_and_loss.revenue_minor)}</strong></article>
     <article><span>Expenses</span><strong>{pounds(data.profit_and_loss.expenses_minor)}</strong></article>
     <article><span>Net result</span><strong>{pounds(data.profit_and_loss.result_minor)}</strong></article>
    </div><AccountsTable entries={data.profit_and_loss.accounts.filter(a=>(a.amount_minor??0)!==0)} field="amount_minor"/></>:
    <p className="statements-no-activity">No posted journal activity in the selected period. No profit or loss figure is reported.</p>}
   </div>}
   {section==='balance'&&<div className="card statements-panel">
    <h3>Provisional balance sheet</h3><p>As of {data.to}. Current-period and prior unclosed income and expenses are shown separately; they haven't been transferred into retained earnings.</p>
    {hasActivity?<><div className="statements-kpis">
     <article><span>Assets</span><strong>{pounds(data.balance_sheet.assets_minor)}</strong></article>
     <article><span>Liabilities</span><strong>{pounds(data.balance_sheet.liabilities_minor)}</strong></article>
     <article><span>Equity</span><strong>{pounds(data.balance_sheet.equity_minor)}</strong></article>
     <article><span>Unclosed result</span><strong>{pounds(data.balance_sheet.unclosed_result_minor)}</strong></article>
    </div>
    <p className={data.balance_sheet.balances?'statements-check':'statements-warning'}>
     {data.balance_sheet.balances?'Accounting equation balances.':'Accounting equation difference: '+pounds(data.balance_sheet.difference_minor)+'. Review posted journals.'}
    </p>
    <AccountsTable entries={data.balance_sheet.accounts.filter(a=>['asset','liability','equity'].includes(a.kind)&&(a.balance_minor??0)!==0)} field="balance_minor"/></>:
    <p className="statements-no-activity">No posted ledger balances exist. A completed balance sheet is not available.</p>}
   </div>}
   {section==='reconciliation'&&<div className="card statements-panel">
    <h3>Bank reconciliation coverage</h3>
    <p>Coverage through {data.to}. These are manual statement matches, not verification of a live bank feed or statement closing balances.</p>
    {data.reconciliation.length?data.reconciliation.map(r=><article className="statements-recon" key={r.profile_id}>
     <h4>{r.label}</h4><div className="statements-kpis">
      <article><span>Matched statement lines</span><strong>{r.matched_lines} of {r.statement_lines}</strong></article>
      <article><span>Unmatched statement lines</span><strong>{r.unmatched_lines}</strong></article>
      <article><span>Unmatched posted cash lines</span><strong>{r.unmatched_ledger_lines}</strong></article>
     </div>
     <p>Net unmatched statement movements: {pounds(r.unmatched_statement_net_minor)} · Net unmatched ledger cash movements: {pounds(r.unmatched_ledger_net_minor)}</p>
    </article>):
    <p className="statements-no-activity">No bank statement profile recorded. Create a GBP profile in Bank reconciliation first.</p>}
   </div>}
  </>}
 </section>
}
