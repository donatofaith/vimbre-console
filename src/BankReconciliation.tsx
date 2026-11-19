import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {supabase,message} from './api'
import './bank-reconciliation.css'

type Profile={id:string;label:string;currency:string;ledger_account_id:string}
type Statement={id:string;profile_id:string;posted_on:string;description:string;external_id:string|null;amount_minor:number;matched_ledger_line_id:number|null;matched_at:string|null;ledger_memo:string|null}
type Candidate={id:number;account_id:string;amount_minor:number;booked_on:string;memo:string}
type Data={profiles:Profile[];statements:Statement[];candidates:Candidate[];currency:'GBP';manual_only:boolean;max_items:number}
const pounds=(pence:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(pence/100)
const localDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const pence=(v:string)=>{if(!/^\\d+(?:\\.\\d{1,2})?$/.test(v))return null;const [whole,fraction='']=v.split('.');const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));return Number.isSafeInteger(amount)&&amount>0?amount:null}
async function bankAction(action:'list'|'create_profile'|'add_line'|'match'|'unmatch',payload:Record<string,unknown>={}):Promise<any>{
 const {data,error}=await supabase.rpc('console_bank_reconcile',{p_action:action,p_payload:payload})
 if(error||!data?.ok)throw Error(error?.message||message(data?.code||'unavailable'))
 return data.data
}

export function BankReconciliation({role}:{role:string}){
 const permitted=role==='owner'||role==='finance'
 const [data,setData]=useState<Data|null>(null)
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [profileName,setProfileName]=useState(''),[profileId,setProfileId]=useState('')
 const [date,setDate]=useState(localDay()),[description,setDescription]=useState(''),[reference,setReference]=useState('')
 const [amount,setAmount]=useState(''),[direction,setDirection]=useState<'in'|'out'>('in')
 const [selected,setSelected]=useState<Record<string,string>>({})
 const [filter,setFilter]=useState<'all'|'unmatched'|'matched'>('unmatched')
 const pending=useRef(false)
 const reload=useCallback(async()=>{setLoading(true);setError('');try{setData(await bankAction('list'))}catch(e){setError(e instanceof Error?e.message:'Unable to load reconciliation records.')}finally{setLoading(false)}},[])
 useEffect(()=>{if(permitted)void reload()},[permitted,reload])
 useEffect(()=>{if(data?.profiles.length&&!data.profiles.some(p=>p.id===profileId))setProfileId(data.profiles[0].id)},[data,profileId])
 const rows=useMemo(()=>data?.statements.filter(s=>s.profile_id===profileId&&(filter==='all'||(filter==='matched')===(s.matched_ledger_line_id!==null)))??[],[data,profileId,filter])
 const matchedCount=data?.statements.filter(s=>s.profile_id===profileId&&s.matched_ledger_line_id!==null).length??0
 const totalCount=data?.statements.filter(s=>s.profile_id===profileId).length??0
 async function mutate(action:'create_profile'|'add_line'|'match'|'unmatch',payload:Record<string,unknown>,success:string){
  if(pending.current)return
  pending.current=true;setBusy(true);setError('');setNotice('')
  try{await bankAction(action,payload);setNotice(success);await reload();if(action==='add_line'){setAmount('');setReference('');setDescription('')}}
  catch(e){setError(e instanceof Error?e.message:'Could not complete reconciliation.')}
  finally{pending.current=false;setBusy(false)}
 }
 async function createProfile(e:React.FormEvent){e.preventDefault();if(!window.confirm('Create a GBP statement profile linked to the existing Cash and bank ledger account?'))return;await mutate('create_profile',{label:profileName},'Statement profile created.')}
 async function addLine(e:React.FormEvent){e.preventDefault();const value=pence(amount);if(!profileId||value===null)return
  await mutate('add_line',{profile_id:profileId,posted_on:date,description:description.trim(),external_id:reference.trim(),amount_minor:direction==='in'?value:-value},'Statement line recorded.')}
 async function updateMatch(row:Statement){
  if(row.matched_ledger_line_id!==null){
   if(!window.confirm('Remove this reconciliation match? The bank line and ledger journal will remain unchanged.'))return
   await mutate('unmatch',{statement_id:row.id},'Match removed.');return
  }
  const value=selected[row.id]
  if(!value)return
  if(!window.confirm('Match this statement line to the selected posted ledger line? The amounts must agree exactly.'))return
  await mutate('match',{statement_id:row.id,ledger_line_id:Number(value)},'Statement and ledger line matched.')
 }
 if(!permitted)return <div className="card"><h2>Reconciliation access required</h2><p>Only Owner and Finance staff can use this section.</p></div>
 return <section className="bank-workspace">
  <div className="bank-heading"><div><h3>Bank reconciliation</h3><p>Enter GBP statement transactions and match them to posted Cash and bank journal lines. This does not connect to your bank or Stripe.</p></div><button className="secondary" onClick={()=>void reload()} disabled={busy||loading}>Refresh</button></div>
  {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="finance-notice" role="status">{notice}</p>}
  {loading?<p role="status">Loading bank records…</p>:data&&<>
   <div className="bank-safety">Manual reconciliation only · Exact amount matching · One bank line per ledger line · No automatic bookkeeping</div>
   {!data.profiles.length?<form className="card bank-profile-form" onSubmit={e=>void createProfile(e)}><h3>Set up a bank statement profile</h3><p>This profile will use your GBP Cash and bank general-ledger account (1000). It is not a bank connection.</p><label>Profile name<input required value={profileName} maxLength={100} minLength={3} onChange={e=>setProfileName(e.target.value)} placeholder="e.g. Business GBP current account"/></label><button className="primary" disabled={busy||profileName.trim().length<3}>{busy?'Saving…':'Create profile'}</button></form>:<>
    <div className="bank-toolbar"><label>Statement profile<select value={profileId} onChange={e=>setProfileId(e.target.value)}>{data.profiles.map(p=><option key={p.id} value={p.id}>{p.label} · {p.currency}</option>)}</select></label><div className="bank-count"><strong>{matchedCount} / {totalCount}</strong><span>statement lines matched</span></div></div>
    <form className="card bank-entry-form" onSubmit={e=>void addLine(e)}><h3>Record statement transaction</h3><p>Use the date, description and amount from your bank statement. Enter a unique bank reference when provided to prevent duplicates.</p><div className="bank-entry-fields">
      <label>Date<input required type="date" min="2000-01-01" max={localDay()} value={date} onChange={e=>setDate(e.target.value)}/></label>
      <label>Money movement<select value={direction} onChange={e=>setDirection(e.target.value as typeof direction)}><option value="in">Money in</option><option value="out">Money out</option></select></label>
      <label>Amount (GBP)<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label>Reference (optional)<input value={reference} maxLength={100} onChange={e=>setReference(e.target.value)} placeholder="Bank transaction reference"/></label>
      <label className="bank-wide">Statement description<input required minLength={2} maxLength={200} value={description} onChange={e=>setDescription(e.target.value)}/></label>
     </div><button className="primary" disabled={busy||pence(amount)===null||description.trim().length<2}>{busy?'Saving…':'Record transaction'}</button></form>
    <div className="card bank-statement-list"><div className="bank-list-header"><div><h3>Statement lines</h3><p>Only exact-amount cash-ledger entries dated within 90 days can be matched.</p></div><label>Show<select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="unmatched">Unmatched</option><option value="matched">Matched</option><option value="all">All</option></select></label></div>
     {rows.length?rows.map(row=>{
      const options=data.candidates.filter(c=>c.account_id===data.profiles.find(p=>p.id===profileId)?.ledger_account_id&&c.amount_minor===row.amount_minor&&Math.abs((new Date(c.booked_on+'T00:00:00Z').getTime()-new Date(row.posted_on+'T00:00:00Z').getTime())/86400000)<=90)
      return <article className="bank-line" key={row.id}><div className="bank-line-info"><strong>{row.description}</strong><span>{row.posted_on}{row.external_id?' · '+row.external_id:''}</span><b>{pounds(row.amount_minor)}</b></div>{row.matched_ledger_line_id!==null?<div className="bank-match"><span>Matched · {row.ledger_memo||'Posted journal'}</span><button type="button" className="secondary" disabled={busy} onClick={()=>void updateMatch(row)}>Unmatch</button></div>:<div className="bank-match"><label>Match posted journal<select value={selected[row.id]||''} onChange={e=>setSelected(s=>({...s,[row.id]:e.target.value}))}><option value="">Choose matching ledger line</option>{options.map(c=><option key={c.id} value={c.id}>{c.booked_on} · {c.memo} · {pounds(c.amount_minor)}</option>)}</select></label><button type="button" className="secondary" disabled={busy||!selected[row.id]} onClick={()=>void updateMatch(row)}>Match</button>{!options.length&&<small>No eligible posted cash-ledger entry with the same amount and a date within 90 days.</small>}</div>}</article>
     }):<p>No {filter==='all'?'':filter+' '}statement lines recorded for this profile.</p>}
    </div>
   </>}
  </>}
 </section>
}
