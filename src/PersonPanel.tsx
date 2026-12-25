import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {message,supabase} from './api'
import {companySeats,companyStatus} from './company-utils'
import {date} from './permissions'
import {initials,roleLabel} from './people-utils'
import {ago} from './relative-time'
import {staffAction} from './StaffInvitation'
type Details={id:string;full_name:string;email:string;role:string;company:string;company_id?:string;active:boolean;last_sign_in_at?:string|null;created_at?:string}
type Company={plan_name?:string;account_status?:string;seats_used?:number;active_people?:number;seat_limit?:number|null;open_tickets?:number}
export function PersonPanel({id,role,canOpenCompany,onClose}:{id:string;role:string;canOpenCompany:boolean;onClose:()=>void}){
 const [person,setPerson]=useState<Details|null>(null),[company,setCompany]=useState<Company|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0)
 const heading=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{heading.current?.focus({preventScroll:true})},[id])
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented)onClose()};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[onClose])
 useEffect(()=>{
  let live=true;setPerson(null);setCompany(null);setError('');setNotice('')
  void (async()=>{
   try{
    const {data,error}=await supabase.rpc('console_account_actions',{p_action:'person',p_payload:{id}})
    if(!live)return
    if(error||!data?.ok){setError(message(data?.code));return}
    const found=data.data as Details;setPerson(found)
    if(!canOpenCompany||!found.company_id)return
    const reply=await supabase.rpc('console_company_workspace',{p_company:found.company_id})
    if(live&&!reply.error&&reply.data?.ok)setCompany(reply.data.data as Company)
   }catch{if(live)setError('These details could not be loaded. Please retry.')}
  })()
  return()=>{live=false}
 },[id,canOpenCompany,retry])
 async function reset(){
  if(!person||busy||!window.confirm('Send a password reset email to '+person.email+'?'))return
  setBusy(true);setError('');setNotice('')
  try{await staffAction({action:'reset_password',id:person.id});setNotice('Email accepted for delivery.')}catch(e){setError(e instanceof Error?e.message:'The email could not be sent.')}finally{setBusy(false)}
 }
 return <aside className="person-panel" aria-labelledby="person-title">
  <div className="person-panel-head"><span className="person-avatar" aria-hidden="true">{person?initials(person.full_name):''}</span><div><h2 id="person-title" tabIndex={-1} ref={heading}>{person?.full_name??'User details'}</h2>{person&&<p>{person.email}</p>}</div><button className="panel-close" aria-label="Close details" onClick={onClose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
  {error&&<p className="error" role="alert">{error}</p>}{error&&!person&&<button className="secondary" onClick={()=>setRetry(n=>n+1)}>Retry</button>}{notice&&<p className="staff-notice" role="status">{notice}</p>}
  {!person?!error&&<p role="status">Loading details…</p>:<>
   <dl><div><dt>Role</dt><dd>{roleLabel(person.role)}</dd></div><div><dt>Account</dt><dd className={person.active?'is-good':'is-bad'}>{person.active?'Active':'Inactive'}</dd></div><div><dt>Last sign in</dt><dd>{person.last_sign_in_at?ago(person.last_sign_in_at):'Never'}</dd></div>{person.created_at&&<div><dt>Joined</dt><dd>{date(person.created_at)}</dd></div>}</dl>
   <section><h3>{person.company}</h3>{company&&<dl>{role!=='growth'&&<div><dt>Plan</dt><dd>{company.plan_name??'Not recorded'}</dd></div>}{company.account_status&&<div><dt>Status</dt><dd>{companyStatus(company.account_status)}</dd></div>}{(company.seats_used??company.active_people)!==undefined&&<div><dt>Seats used</dt><dd>{companySeats((company.seats_used??company.active_people)!,company.seat_limit)}</dd></div>}{company.open_tickets!==undefined&&<div><dt>Open tickets</dt><dd>{company.open_tickets}</dd></div>}</dl>}{canOpenCompany&&person.company_id&&<Link className="panel-link" to={'/companies?company='+person.company_id}>Open company</Link>}</section>
   {['owner','support'].includes(role)&&<button className="secondary" disabled={busy||!person.active} onClick={()=>void reset()}>{busy?'Sending…':'Send password reset'}</button>}
  </>}
 </aside>
}
