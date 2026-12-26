import {useEffect,useMemo,useState} from 'react'
import {Link} from 'react-router-dom'
import {supabase} from './api'
import {buildCostRegister,summarizeCostRegister,type ExpenseRecord,type PayrollRecord} from './finance-register'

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
 return <section className="panel" aria-label="Costs recorded in Company finances">
  <div className="panel-head"><h2>Recorded costs for {new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month))}</h2><Link to="/billing?tab=company-finances&finance=register">Open cost register</Link></div>
  {loading?<p role="status" className="panel-note">Loading recorded costs…</p>:error?<p role="alert" className="panel-note">{error} <Link to="/billing?tab=company-finances">View Company finances</Link></p>:summary&&<>
   <dl className="figure-list"><div><dt>Marked paid</dt><dd>{gbp(summary.paidGbpMinor)}</dd></div><div><dt>Records</dt><dd>{summary.count}</dd></div><div><dt>Still to pay</dt><dd>{summary.pendingCount}</dd></div></dl>
   {summary.missingFx>0&&<p className="panel-note">{summary.missingFx} {summary.missingFx===1?'record has':'records have'} no exchange rate and {summary.missingFx===1?'is':'are'} not included in the amount.</p>}
  </>}
 </section>
}
