import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {supabase,message} from './api'
import {useReport} from './reporting'
import {chartScale,needsAttention,ticketWaiting,type Flag,type Ticket} from './attention'
import {todayValue,type TrendPoint} from './today-data'
import {ago} from './relative-time'
import './today.css'
type TodayData={checked_at:string;snapshot_at:string|null;oldest_ticket?:string|null;trends?:Record<string,{label:string;series:TrendPoint[]}>;comparisons?:Record<string,{delta:number;label:string}>;latest_companies?:{id:string;name:string;created_at:string}[];latest_tickets?:Ticket[]}&Record<string,unknown>
const numbers:[string,string][]=[['monthly_billing','Monthly billing'],['paying_companies','Paying companies'],['active_companies','Active this week'],['new_companies','New this week'],['ai_cost_usd','AI cost this month']]
const waiting:[string,string,string][]=[['failed_payments','failed payment','failed payments'],['tickets_waiting','ticket waiting','tickets waiting'],['trials_ending','trial ending in 7 days','trials ending in 7 days']]
const shortDay=(day:string)=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day))
const pounds=(minor:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',maximumFractionDigits:minor%100?2:0}).format(minor/100)

const show=(key:string,value:number|null)=>key==='monthly_billing'&&value!==null?pounds(value):todayValue(key,value)

export function BillingTrend({series}:{series:TrendPoint[]}){
 const known=series.map((p,i)=>({...p,i})).filter((p):p is {day:string;value:number;i:number}=>p.value!==null&&Number.isFinite(p.value))
 if(known.length<2)return <p className="muted">More recorded dates are needed to draw this chart.</p>
 const {step,top}=chartScale(known.map(p=>p.value)),x=(i:number)=>70+i*550/Math.max(1,series.length-1),y=(v:number)=>176-v/top*156
 const runs=known.reduce<(typeof known)[]>((all,p)=>{const run=all.at(-1);if(run&&run.at(-1)!.i===p.i-1)run.push(p);else all.push([p]);return all},[])
 const last=known.at(-1)!,every=Math.ceil(series.length/6),ticks=Array.from({length:Math.round(top/step)+1},(_,i)=>i*step)
 return <svg className="billing-trend" viewBox="0 0 640 206" role="img" aria-label={`Monthly billing from ${shortDay(known[0].day)} to ${shortDay(last.day)}, latest ${pounds(last.value)}`}>
  {ticks.map(t=><g key={t}><path className="grid" d={`M62 ${y(t)}H628`}/><text x="54" y={y(t)+4} textAnchor="end">{pounds(t)}</text></g>)}
  {runs.map(run=>{const line=run.map(p=>`${x(p.i)} ${y(p.value)}`).join('L');return <g key={run[0].i}>{run.length>1&&<><path className="area" d={`M${line}L${x(run.at(-1)!.i)} 176L${x(run[0].i)} 176Z`}/><path className="line" d={'M'+line}/></>}{run.length===1&&<circle cx={x(run[0].i)} cy={y(run[0].value)} r="3"/>}</g>})}
  <circle className="latest" cx={x(last.i)} cy={y(last.value)} r="5"/>
  {series.map((p,i)=>(series.length-1-i)%every===0&&<text key={p.day} x={x(i)} y="200" textAnchor="middle">{shortDay(p.day)}</text>)}
 </svg>
}

export function Today({role,permissions}:{role:string;permissions:Record<string,string>}){
 const [data,setData]=useState<TodayData|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0),[all,setAll]=useState(false)
 const latest=data?.latest_tickets??[]
 const [tickets,setTickets]=useState<Ticket[]|null>(null),[moving,setMoving]=useState(''),[archived,setArchived]=useState<Ticket|null>(null),[ticketError,setTicketError]=useState('')
 const seesTickets=Boolean(permissions.support)&&['owner','support','customer_success','engineering'].includes(role),canArchive=seesTickets&&['owner','support'].includes(role)
 const flags=useReport<{items:Flag[]}>('attention')
 useEffect(()=>{let live=true;setLoading(true);setError('');setData(null);void Promise.resolve(supabase.rpc('console_today_workspace')).then(({data,error})=>{if(!live)return;if(!error&&data?.ok)setData(data.data as TodayData);else setError(message(data?.code||'unavailable'))}).catch(()=>{if(live)setError('Today could not be loaded. Please try again.')}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[revision])
 useEffect(()=>{if(!seesTickets)return;let live=true;void Promise.resolve(supabase.rpc('console_support_triage',{p_action:'list',p_payload:{}})).then(({data,error})=>{if(live&&!error&&data?.ok)setTickets(data.data as Ticket[])}).catch(()=>{/* The five latest tickets are shown instead. */});return()=>{live=false}},[revision,seesTickets])
 async function move(ticket:Ticket,action:'archive'|'restore'){
  if(moving)return
  setMoving(ticket.id);setTicketError('')
  try{
   const {data,error}=await supabase.rpc('console_support_triage',{p_action:action,p_payload:{ticket_id:ticket.id}})
   if(error||!data?.ok)throw Error(message(data?.code??'unavailable'))
   const at=(data.data as {archived_at:string|null}).archived_at
   setTickets(all=>(all??latest).map(t=>t.id===ticket.id?{...t,archived_at:at,updated_at:at??t.updated_at}:t))
   setArchived(action==='archive'?ticket:null)
  }catch(e){setTicketError(e instanceof Error?e.message:'The ticket could not be changed.')}finally{setMoving('')}
 }
 const refresh=()=>{setArchived(null);setTicketError('');setRevision(n=>n+1);flags.refresh()}
 const known=tickets??latest,tasks=needsAttention(flags.data?.items??[],known),shown=all?tasks:tasks.slice(0,6)
 const totals:Record<string,unknown>={...data,...(tickets?{tickets_waiting:tickets.filter(ticketWaiting).length}:{})},counts=waiting.filter(([k])=>typeof totals[k]==='number'&&(totals[k] as number)>0)
 const recent=data?[...(data.latest_companies??[]).map(c=>({key:'c'+c.id,name:c.name,what:'signed up',at:c.created_at,to:'/companies?company='+c.id})),...(data.latest_tickets??[]).map(t=>({key:'t'+t.id,name:t.company_name,what:'sent a ticket',at:t.created_at,to:'/support?ticket='+t.id}))].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,6):[]
 const billing=data&&typeof data.monthly_billing==='number'?data.trends?.monthly_billing:undefined
 return <section className="today-page" aria-labelledby="page-title">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Today</h1><p>{new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/London'}).format(new Date())}{data?.snapshot_at&&`. Figures recorded ${ago(data.snapshot_at).toLowerCase()}.`}</p></div><button className="secondary" disabled={loading||flags.loading} onClick={refresh}>{loading||flags.loading?'Refreshing…':'Refresh'}</button></div>
  {error?<p role="alert" className="error">{error}</p>:loading?<p role="status">Loading today…</p>:data&&<>
   <section className="panel attention" aria-labelledby="attention-title">
    <div className="panel-head"><h2 id="attention-title">{flags.loading?'What needs you':tasks.length?`${tasks.length} ${tasks.length===1?'thing needs':'things need'} you`:'Nothing needs you right now'}</h2>{counts.length>0&&<p>{counts.map(([k,one,many])=>`${totals[k]} ${totals[k]===1?one:many}`).join(', ')}</p>}</div>
    {archived&&<p className="panel-notice" role="status">Ticket #{archived.ticket_number} archived. Nothing was sent to the customer.<button disabled={Boolean(moving)} onClick={()=>void move(archived,'restore')}>Undo</button></p>}{ticketError&&<p role="alert" className="error">{ticketError}</p>}
    {flags.error&&<p role="alert" className="error">{flags.error}</p>}
    {flags.loading?<p className="panel-note" role="status">Checking for alerts…</p>:<>{shown.length>0&&<ul>{shown.map(t=><li key={t.key}><span className={'task-kind is-'+t.tone}>{t.label}</span><strong>{t.name}</strong><span className="task-detail">{t.detail}</span><span className="task-when">{t.when?ago(t.when):''}</span><span className="task-actions">{t.ticket&&canArchive&&<button disabled={Boolean(moving)} aria-label={`Archive ticket #${t.ticket.ticket_number} from ${t.name}`} onClick={()=>void move(t.ticket!,'archive')}>{moving===t.ticket.id?'Archiving…':'Archive'}</button>}{permissions[t.page]&&<Link to={t.to} aria-label={`${t.action}: ${t.name}`}>{t.action}</Link>}</span></li>)}</ul>}{tasks.length>6&&<button className="panel-more" onClick={()=>setAll(!all)}>{all?'Show fewer':`Show all ${tasks.length}`}</button>}</>}
   </section>
   <dl className="panel key-numbers" aria-label="Key numbers">{numbers.filter(([k])=>Object.hasOwn(data,k)).map(([k,label])=>{const value=data[k] as number|null,change=data.comparisons?.[k];return <div key={k}><dt>{label}</dt><dd className={value===null?'is-missing':undefined}>{show(k,value)}</dd><dd className={'change'+(change&&change.delta&&k!=='ai_cost_usd'?change.delta>0?' is-up':' is-down':'')}>{value===null?k==='ai_cost_usd'?'Some usage costs are missing':'Awaiting verified billing':change?<>{change.delta===0?'No change':`${change.delta>0?'Up':'Down'} ${show(k,Math.abs(change.delta))}`} <span className="sr-only">{change.label}</span></>:''}</dd></div>})}</dl>
   <div className="today-lower">
    {billing&&<section className="panel" aria-labelledby="billing-title"><div className="panel-head"><h2 id="billing-title">Monthly billing</h2>{permissions.money&&<Link to="/money">Open Money</Link>}</div><div className="panel-body"><BillingTrend series={billing.series}/></div></section>}
    {(data.latest_companies||data.latest_tickets)&&<section className="panel" aria-labelledby="recent-title"><div className="panel-head"><h2 id="recent-title">Just happened</h2></div>{recent.length?<ul className="recent">{recent.map(r=><li key={r.key}><span><Link to={r.to}>{r.name}</Link> {r.what}</span><time dateTime={r.at}>{ago(r.at)}</time></li>)}</ul>:<p className="panel-note">No signups or tickets yet.</p>}</section>}
   </div>
  </>}
 </section>
}
