import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {supabase,message} from './api'
import {BankReconciliation} from './BankReconciliation'
import {AccountingStatements} from './AccountingStatements'
import {date as day} from './permissions'
import './today.css'
import './people.css'
import './companies.css'
import './general-ledger.css'

type Account={id:string;code:string;name:string;kind:string;active:boolean}
type Line={account_id:string;account_code:string;account_name:string;debit_minor:number;credit_minor:number;description:string}
type Journal={id:string;booked_on:string;memo:string;status:'draft'|'posted';created_at:string;posted_at:string|null;reverses_id:string|null;lines:Line[]}
type Balance={account_id:string;code:string;name:string;kind:string;debit_minor:number;credit_minor:number}
type Data={accounts:Account[];journals:Journal[];trial_balance:Balance[];currency:'GBP';limited_to:number;manual_only:boolean}
type EditorLine={account_id:string;side:'debit'|'credit';amount:string;description:string}
const blankLine=():EditorLine=>({account_id:'',side:'debit',amount:'',description:''})
const pounds=(minor:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(minor/100)
const toMinor=(value:string)=>{if(!/^\d+(?:\.\d{1,2})?$/.test(value))return null;const [whole,dec='']=value.split('.');const n=Number(whole)*100+Number(dec.padEnd(2,'0'));return Number.isSafeInteger(n)&&n>0?n:null}
const localDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
async function ledgerAction(action:'list'|'draft'|'post'|'reverse',payload:Record<string,unknown>={}):Promise<any>{
 const {data,error}=await supabase.rpc('console_ledger_actions',{p_action:action,p_payload:payload})
 if(error||!data?.ok)throw Error(error?.message||message(data?.code||'unavailable'))
 return data.data
}
export function GeneralLedger({role}:{role:string}){
 const permitted=role==='owner'||role==='finance'
 const [data,setData]=useState<Data|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true)
 const [error,setError]=useState(''),[notice,setNotice]=useState('')
 const [view,setView]=useState<'journals'|'balances'|'accounts'|'reconcile'|'statements'>('journals')
 const [date,setDate]=useState(localDate()),[memo,setMemo]=useState('')
 const [lines,setLines]=useState<EditorLine[]>([{...blankLine(),side:'debit'},{...blankLine(),side:'credit'}])
 const [expanded,setExpanded]=useState<string|null>(null)
 const [formOpen,setFormOpen]=useState(false)
 const pending=useRef(false)
 const refresh=useCallback(async()=>{setLoading(true);setError('');try{setData(await ledgerAction('list'))}catch(e){setError(e instanceof Error?e.message:'Ledger could not be loaded.')}finally{setLoading(false)}},[])
 useEffect(()=>{if(permitted)void refresh()},[permitted,refresh])
 const prepared=useMemo(()=>lines.map(l=>({account_id:l.account_id,debit_minor:l.side==='debit'?toMinor(l.amount)??0:0,credit_minor:l.side==='credit'?toMinor(l.amount)??0:0,description:l.description})),[lines])
 const debitTotal=prepared.reduce((s,l)=>s+l.debit_minor,0),creditTotal=prepared.reduce((s,l)=>s+l.credit_minor,0)
 const canSave=!busy&&memo.trim().length>=3&&lines.length>=2&&lines.every(l=>l.account_id&&toMinor(l.amount)!==null)&&debitTotal>0&&debitTotal===creditTotal
 const setLine=(index:number,patch:Partial<EditorLine>)=>setLines(current=>current.map((l,i)=>i===index?{...l,...patch}:l))
 async function mutate(action:'draft'|'post'|'reverse',payload:Record<string,unknown>,success:string){
  if(pending.current)return
  pending.current=true;setBusy(true);setError('');setNotice('')
  try{await ledgerAction(action,payload);setNotice(success);if(action==='draft'){setMemo('');setLines([{...blankLine(),side:'debit'},{...blankLine(),side:'credit'}]);setFormOpen(false)}await refresh()}
  catch(e){setError(e instanceof Error?e.message:'Ledger action failed.')}
  finally{pending.current=false;setBusy(false)}
 }
 async function create(e:React.FormEvent){e.preventDefault();if(!canSave)return;await mutate('draft',{booked_on:date,memo:memo.trim(),currency:'GBP',lines:prepared},'Balanced draft created. Review it before posting.')}
 async function changeStatus(j:Journal,action:'post'|'reverse'){
  const messageText=action==='post'?'Post this journal permanently? Posted entries cannot be edited.':'Post a reversing journal for this entry? The original remains in the audit trail.'
  if(!window.confirm(messageText))return
  await mutate(action,{id:j.id},action==='post'?'Journal posted.':'Reversal posted.')
 }
 if(!permitted)return <div className="card"><h2>Accounting access required</h2><p>Only the Owner and Finance roles can view or post ledger entries.</p></div>
 return <section className="gl-workspace" aria-label="Manual general ledger">
  <div className="gl-heading"><div><h2>General ledger</h2><p>Journals in pounds, entered by hand. A posted journal cannot be edited, only reversed.</p></div><div className="heading-actions">{view!=='reconcile'&&view!=='statements'&&<button className="secondary" type="button" onClick={()=>void refresh()} disabled={loading||busy}>Refresh</button>}{view==='journals'&&!formOpen&&data&&<button type="button" className="primary" onClick={()=>setFormOpen(true)}>New journal</button>}</div></div>
  {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="finance-notice" role="status">{notice}</p>}
  {loading&&!data?<p role="status">Loading the ledger…</p>:data&&<>
   <nav className="sub-tabs" aria-label="Ledger sections">
    {([['journals','Journals'],['balances','Trial balance'],['accounts','Chart of accounts'],['reconcile','Bank reconciliation'],['statements','Statements']] as const).map(([id,label])=><button type="button" key={id} onClick={()=>setView(id)} aria-current={view===id?'page':undefined}>{label}</button>)}
   </nav>
   {view==='journals'&&<>
    {formOpen&&<form className="card gl-editor" onSubmit={e=>void create(e)}>
     <h3>New journal</h3><p>Add two or more lines that balance. Saving keeps it as a draft until you post it.</p>
     <div className="gl-editor-fields"><label>Date<input type="date" value={date} max={localDate()} min="2000-01-01" onChange={e=>setDate(e.target.value)} required/></label><label>Memo<input value={memo} maxLength={280} onChange={e=>setMemo(e.target.value)} placeholder="Purpose of the journal" required/></label></div>
     <div className="gl-editor-lines">
      {lines.map((line,i)=><div key={i} className="gl-editor-line">
       <label>Account<select value={line.account_id} onChange={e=>setLine(i,{account_id:e.target.value})} required><option value="">Choose account</option>{data.accounts.filter(a=>a.active).map(a=><option value={a.id} key={a.id}>{a.code} {a.name}</option>)}</select></label>
       <label>Side<select value={line.side} onChange={e=>setLine(i,{side:e.target.value as EditorLine['side']})}><option value="debit">Debit</option><option value="credit">Credit</option></select></label>
       <label>Amount in pounds<input type="number" min="0.01" step="0.01" value={line.amount} onChange={e=>setLine(i,{amount:e.target.value})} required/></label>
       {lines.length>2&&<button type="button" className="secondary" onClick={()=>setLines(ls=>ls.filter((_,j)=>j!==i))}>Remove</button>}
      </div>)}
     </div>
     <div className="gl-editor-footer"><button type="button" className="secondary" disabled={lines.length>=20} onClick={()=>setLines(x=>[...x,blankLine()])}>Add line</button><span>Debits {pounds(debitTotal)}, credits {pounds(creditTotal)}</span><button type="button" className="secondary" disabled={busy} onClick={()=>setFormOpen(false)}>Cancel</button><button className="primary" disabled={!canSave}>{busy?'Saving…':'Save draft'}</button></div>
     {debitTotal!==creditTotal&&<p className="gl-hint">Debits and credits must match before saving.</p>}
    </form>}
    <div className="panel gl-journal-list"><div className="panel-head"><h3>Journals</h3>{data.journals.length>0&&<p>{data.journals.length>=100?'Latest 100':data.journals.length+' recorded'}</p>}</div>
     {data.journals.length?data.journals.map(j=><article className="gl-journal" key={j.id}>
      <button type="button" className="gl-journal-toggle" aria-expanded={expanded===j.id} onClick={()=>setExpanded(x=>x===j.id?null:j.id)}><strong>{j.memo}</strong><span>{day(j.booked_on)}{j.reverses_id?', reversal':''}</span><span className={'company-state is-'+(j.status==='posted'?'paying':'trial')}>{j.status==='posted'?'Posted':'Draft'}</span></button>
      {expanded===j.id&&<div className="gl-journal-body">
       {j.lines.map((l,i)=><div key={i}><span>{l.account_code} {l.account_name}</span><span>{l.debit_minor?pounds(l.debit_minor)+' debit':pounds(l.credit_minor)+' credit'}</span></div>)}
       <div className="gl-journal-actions">{j.status==='draft'&&<button type="button" className="primary" disabled={busy} onClick={()=>void changeStatus(j,'post')}>Post journal</button>}{j.status==='posted'&&!j.reverses_id&&!data.journals.some(x=>x.reverses_id===j.id)&&<button className="secondary" type="button" disabled={busy} onClick={()=>void changeStatus(j,'reverse')}>Create reversing entry</button>}</div>
      </div>}
     </article>):<p className="panel-note">No manual journals recorded yet.</p>}
    </div>
   </>}
   {view==='balances'&&<div className="panel gl-balance"><div className="panel-head"><h3>Trial balance</h3><p>Posted journals only</p></div><div className="table-wrap">
    <table><thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead><tbody>{data.trial_balance.map(a=><tr key={a.account_id}><td data-label="Account">{a.code} {a.name}</td><td data-label="Debit">{pounds(Math.max(a.debit_minor-a.credit_minor,0))}</td><td data-label="Credit">{pounds(Math.max(a.credit_minor-a.debit_minor,0))}</td></tr>)}</tbody></table></div></div>}
   {view==='reconcile'&&<BankReconciliation role={role}/>}
   {view==='statements'&&<AccountingStatements role={role}/>}
   {view==='accounts'&&<div className="panel gl-balance"><div className="panel-head"><h3>Chart of accounts</h3><p>{data.accounts.length} accounts</p></div><div className="table-wrap"><table><thead><tr><th>Code</th><th>Account</th><th>Type</th></tr></thead><tbody>{data.accounts.map(a=><tr key={a.id}><td data-label="Code">{a.code}</td><td data-label="Account">{a.name}</td><td data-label="Type">{a.kind[0].toUpperCase()+a.kind.slice(1)}</td></tr>)}</tbody></table></div></div>}
  </>}
 </section>
}
