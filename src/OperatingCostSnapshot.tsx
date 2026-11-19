import {useEffect,useMemo,useState} from 'react'
import {Link} from 'react-router-dom'
import {supabase} from './api'
import {buildCostRegister,summarizeCostRegister,type ExpenseRecord,type PayrollRecord} from './finance-register'
import './operating-cost-snapshot.css'

type FinanceCostData={
 month:string
 expenses:ExpenseRecord[]
 salary_payments:PayrollRecord[]
 ai:{usd_to_gbp:number|null;ngn_to_gbp:number|null;fx_date:string|null}
}
const gbp=(minor:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(minor/100)
export function OperatingCostSnapshot({month}:{month:string}){
 const [data,setData]=useState<FinanceCostData|null>(null)
 const [loading,setLoading]=useState(true),[error,setError]=useState('')
 useEffect(()=>{
  let active=true
  setLoading(true);setError('');setData(null)
  void (async()=>{
   const {data:result,error:failure}=await supabase.rpc('console_finance_actions',{p_action:'list',p_payload:{month}})
   if(!active)return
   if(failure||!result?.ok||!result.data){setError('Recorded operating costs are temporarily unavailable.');setLoading(false);return}
   setData(result.data as FinanceCostData);setLoading(false)
  })().catch(()=>{if(active){setLoading(false);setError('Recorded operating costs are temporarily unavailable.')}})
  return ()=>{active=false}
 },[month])
 const summary=useMemo(()=>{
  if(!data)return null
  const entries=buildCostRegister(data.expenses,data.salary_payments,{usd_to_gbp:data.ai.usd_to_gbp,ngn_to_gbp:data.ai.ngn_to_gbp})
  return summarizeCostRegister(entries)
 },[data])
 return <section className="card cost-source-panel" aria-label="Operating costs recorded in Company finances">
  <div className="cost-source-heading">
   <div><h2>Recorded operating costs</h2><p>Expenses and payroll from Company finances · {month.slice(0,7)}</p></div>
   <Link to="/billing?tab=company-finances&finance=register">Open cost register</Link>
  </div>
  {loading?<p role="status" className="cost-source-note">Loading recorded costs…</p>:error?<p role="alert" className="cost-source-note">{error} <Link to="/billing?tab=company-finances">View Company finances</Link></p>:summary&&<>
   <div className="cost-source-stats">
    <div><span>Recorded items</span><strong>{summary.count}</strong></div>
    <div><span>Marked paid (GBP equivalent)</span><strong>{summary.missingFx?'Partial · ':''}{gbp(summary.paidGbpMinor)}</strong></div>
    <div><span>Outstanding items</span><strong>{summary.pendingCount}</strong></div>
   </div>
   {summary.missingFx>0&&<p className="cost-source-warning">{summary.missingFx} items lack a GBP conversion. The amount above excludes those items and is not a complete spending total.</p>}
   <p className="cost-source-note">These are recorded operating costs—not reconciled bank payments, Stripe revenue, or the separate manual cash-spending input. They are not added together automatically.</p>
  </>}
 </section>
}
