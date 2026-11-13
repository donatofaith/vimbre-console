import {useEffect,useRef,useState} from 'react'
import {useLocation} from 'react-router-dom'
import {messageAudience} from './message-audience'
import {personalise,recipientIds} from './message-personalization'
import type {RecipientPreview} from './message-personalization'
import {supabase,message} from './api'

type Draft={id:string;title:string;body:string;message_type:string;audience:string;audience_value:string;link:string;expires_at:string;status:string;revision:number;email_enabled?:boolean;delivered?:number;opened?:number;scheduled_at?:string|null;sent_at?:string|null}
type Confirm={count:number;revision:number;email_count?:number}
const clock=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'})
const audienceLabel:Record<string,string>={everyone:'Everyone',admins:'HR Admins',plan:'One plan',company:'One company',person:'One person',selected:'Selected people'}
const fresh=():Draft=>({id:crypto.randomUUID(),title:'',body:'',message_type:'product_update',audience:'everyone',audience_value:'',link:'/app/my-day',expires_at:'',status:'draft',revision:1,email_enabled:false})
async function call(action:string,payload:Record<string,unknown>={}){
 try{
  const {data,error}=await supabase.rpc('console_dispatch',{p_action:action,p_payload:payload})
  return error?{ok:false,code:'unavailable'}:data as {ok:boolean;code?:string;data?:any}
 }catch{return {ok:false,code:'unavailable'}}
}
function status(row:Draft,now:number){
 if(row.status==='sent')return 'Sent'
 if(row.status==='draft')return 'Draft'
 if(row.expires_at&&Date.parse(row.expires_at)<=now)return 'Delivery window expired'
 if(row.delivered)return 'Partially delivered'
 return row.scheduled_at&&Date.parse(row.scheduled_at)>now?'Scheduled':'Queued'
}
export function MessagesPage({role}:{role:string}){
 const location=useLocation()
 const starting=()=>({...fresh(),...messageAudience(role,location.search)})
 const [draft,setDraft]=useState<Draft>(starting)
 const [rows,setRows]=useState<Draft[]>([])
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[historyError,setHistoryError]=useState('')
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[schedule,setSchedule]=useState('')
 const [revision,setRevision]=useState(0),[confirmation,setConfirmation]=useState<Confirm|null>(null)
 const [test,setTest]=useState<{title:string;body:string}|null>(null)
 const [deliveryEnabled,setDeliveryEnabled]=useState<boolean|null>(null)
 const [people,setPeople]=useState<RecipientPreview[]>([]),[peopleQuery,setPeopleQuery]=useState('')
 const [peopleLoading,setPeopleLoading]=useState(false),[peopleError,setPeopleError]=useState('')
 const pending=useRef(false),form=useRef<HTMLFormElement>(null)
 const companyContext=draft.audience==='company'&&draft.audience_value===new URLSearchParams(location.search).get('company')&&typeof location.state?.companyName==='string'?location.state.companyName:null
 const selectedIds=recipientIds(draft.audience_value)
 const selectedPerson=people.find(p=>p.id===draft.audience_value)||people.find(p=>selectedIds.includes(p.id))
 const now=Date.now()
 useEffect(()=>{let active=true;void call('readiness').then(r=>{if(active)setDeliveryEnabled(r.ok?r.data?.enabled===true:null)});return()=>{active=false}},[revision])
 useEffect(()=>{setDraft(d=>({...d,...messageAudience(role,location.search)}));setConfirmation(null)},[role,location.search])
 useEffect(()=>{
  let active=true;setLoading(true);setHistoryError('')
  void call('list').then(r=>{
   if(!active)return
   if(r.ok&&Array.isArray(r.data))setRows(r.data)
   else setHistoryError('Message history could not be loaded. Please try again.')
   setLoading(false)
  })
  return()=>{active=false}
 },[revision])
 useEffect(()=>{
  if(role!=='owner')return
  let active=true
  const timeout=setTimeout(()=>{
   setPeopleLoading(true);setPeopleError('')
   void call('people',{query:peopleQuery.trim()}).then(r=>{
    if(!active)return
    if(r.ok&&Array.isArray(r.data))setPeople(r.data)
    else setPeopleError('Recipients could not be loaded. Try another search.')
    setPeopleLoading(false)
   })
  },200)
  return()=>{active=false;clearTimeout(timeout)}
 },[role,peopleQuery,revision])
 function choose(next:Draft){setDraft(next);setSchedule('');setConfirmation(null);setTest(null);setNotice('');setError('')}
 function edit(key:keyof Draft,value:string|boolean){setDraft(d=>({...d,[key]:value}));setConfirmation(null);setNotice('');setTest(null)}
 function toggle(id:string){
  const ids=new Set(selectedIds)
  if(ids.has(id))ids.delete(id);else if(ids.size<100)ids.add(id)
  edit('audience_value',[...ids].join(','))
 }
 async function save(){
  const result=await call('save',{...draft,ticket_id:new URLSearchParams(location.search).get('ticket')})
  if(!result.ok||!result.data)throw Error(result.code==='invalid_input'?'The draft was not saved. Check the recipient selection, message fields and button link.':result.code||'unavailable')
  setDraft(result.data as Draft);setRevision(i=>i+1)
  return result.data as Draft
 }
 async function act(action:'save'|'preview'|'test'|'send'|'cancel',target=draft){
  if(pending.current||((action==='preview'||action==='test'||action==='save')&&!form.current?.reportValidity()))return
  if((action==='preview'||action==='test'||action==='save')&&draft.audience==='selected'&&!selectedIds.length){setError('Select at least one person.');return}
  pending.current=true;setBusy(true);setError('');setNotice('')
  try{
   if(action==='save'){await save();setNotice('Draft saved.');return}
   let current=target
   if(action==='preview'||action==='test')current=await save()
   const result=await call(action,{id:current.id,...(action==='send'?{...confirmation,scheduled_at:schedule?new Date(schedule).toISOString():null}:{})})
   if(!result.ok)throw Error(result.code||'unavailable')
   if(action==='preview')setConfirmation(result.data as Confirm)
   else if(action==='test'){setTest(result.data);setNotice('Test preview generated. No customer received it.')}
   else{
    setNotice(action==='cancel'?'Scheduled message cancelled.':schedule?'Message scheduled.':'Message queued for delivery.')
    setConfirmation(null);setTest(null);setSchedule('');setDraft(starting());setRevision(i=>i+1)
   }
  }catch(e){setError(e instanceof Error&&e.message==='conflict'?'The draft or recipient list changed. Review recipients again.':message(e instanceof Error?e.message:'unavailable'))}
  finally{pending.current=false;setBusy(false)}
 }
 const locked=draft.status!=='draft'
 const previewTitle=personalise(draft.title,selectedPerson,companyContext||undefined)
 const previewBody=personalise(draft.body,selectedPerson,companyContext||undefined)
 return <section className="stage-page">
  <div className="page-heading"><h1 id="page-title" tabIndex={-1}>Messages to users</h1><button className="secondary" type="button" disabled={busy} onClick={()=>choose(starting())}>New message</button></div>
  {error&&<p role="alert" className="stage-error">{error}</p>}{notice&&<p role="status" className="stage-notice">{notice}</p>}
  <div className="stage-columns">
   <form ref={form} className="card stage-form" onSubmit={e=>{e.preventDefault();void act('save')}}>
    <label>Title<input required maxLength={120} value={draft.title} disabled={busy||locked} onChange={e=>edit('title',e.target.value)}/></label>
    <label>Message type<select value={draft.message_type} disabled={busy||locked} onChange={e=>edit('message_type',e.target.value)}>{['announcement','product_update','maintenance','billing','personal_note'].map(x=><option key={x} value={x}>{({announcement:'Announcement',product_update:'Product update',maintenance:'Maintenance',billing:'Billing',personal_note:'Personal note'} as Record<string,string>)[x]}</option>)}</select></label>
    <label htmlFor="broadcast-message">Message</label><textarea id="broadcast-message" rows={7} required maxLength={5000} disabled={busy||locked} value={draft.body} onChange={e=>edit('body',e.target.value)}/>
    <p>Use {'{first_name}'} and {'{company_name}'} to personalise each message.</p>
    <label>Recipients<select value={draft.audience} disabled={busy||locked||['support','customer_success'].includes(role)} onChange={e=>{edit('audience',e.target.value);if(e.target.value!==draft.audience)edit('audience_value','')}}><option value="everyone">Everyone</option><option value="admins">HR Admins</option><option value="plan">One plan</option><option value="company">One company</option><option value="person">One person</option>{role==='owner'&&<option value="selected">Select people</option>}</select></label>
    {companyContext?<div className="message-company-context"><span>Company</span><strong>{companyContext}</strong></div>:['plan','company','person'].includes(draft.audience)&&<label>{draft.audience==='plan'?'Plan name':draft.audience==='company'?'Company ID':'Person ID'}<input required value={draft.audience_value} disabled={busy||locked||role==='support'} onChange={e=>edit('audience_value',e.target.value)}/></label>}
    {role==='owner'&&['person','selected'].includes(draft.audience)&&<fieldset className="message-people">
     <legend>{draft.audience==='selected'?'Choose recipients':'Find a person'}</legend>
     <label>Search name, email or company<input aria-label="Search recipients" value={peopleQuery} disabled={busy||locked} onChange={e=>setPeopleQuery(e.target.value)}/></label>
     {draft.audience==='selected'&&<p>{selectedIds.length} selected · up to 100 people per message</p>}
     {peopleLoading&&<p role="status">Searching…</p>}{peopleError&&<p role="alert">{peopleError}</p>}
     <div className="message-people-list">{people.map(person=><label key={person.id} className="message-person">
      <input type={draft.audience==='selected'?'checkbox':'radio'} name="message-selected-recipient"
       checked={draft.audience==='selected'?selectedIds.includes(person.id):draft.audience_value===person.id}
       disabled={busy||locked} onChange={()=>draft.audience==='selected'?toggle(person.id):edit('audience_value',person.id)}/>
      <span><strong>{person.full_name}</strong><small>{person.email} · {person.company}</small>
       <small>Email: {person.email_consent==='subscribed'?'Subscribed':person.email_consent==='unsubscribed'?'Unsubscribed':'Not subscribed'} · Analytics: {person.analytics_cookies} · Advertising: {person.advertising_cookies}</small></span>
     </label>)}</div>
    </fieldset>}
    <label>Button link<input required value={draft.link} disabled={busy||locked} onChange={e=>edit('link',e.target.value)} pattern="/app/.*"/></label>
    <label>Expires at<input type="datetime-local" disabled={busy||locked} value={draft.expires_at?new Date(Date.parse(draft.expires_at)-new Date(draft.expires_at).getTimezoneOffset()*60000).toISOString().slice(0,16):''} onChange={e=>edit('expires_at',e.target.value?new Date(e.target.value).toISOString():'')}/></label>
    {role==='owner'&&<label className="message-email-option"><input type="checkbox" checked={Boolean(draft.email_enabled)} disabled={busy||locked} onChange={e=>edit('email_enabled',e.target.checked)}/><span><strong>Also email subscribed recipients</strong><small>Only people who explicitly opted in will receive a Brevo email. Every email includes an Unsubscribe link.</small></span></label>}
    <div className="preview"><small>Preview · {selectedPerson?'for '+selectedPerson.full_name:'sample recipient'}</small><strong>{previewTitle}</strong><p>{previewBody}</p></div>
    <button className="primary" disabled={busy||locked}>Save draft</button><p className="message-save-explanation">Saving keeps this message private in the Console. It does not notify or email any customers. Use Review recipients, then Confirm send when you are ready.</p><p className="message-save-help">Saving a draft does not notify anyone. You can review recipients and confirm the send separately.</p>
    {role!=='growth'&&<><button type="button" className="secondary" disabled={busy||locked||!draft.title||!draft.body} onClick={()=>void act('test')}>Preview a test message</button>
    <label>Send at<input type="datetime-local" disabled={busy||locked} value={schedule} onChange={e=>{setSchedule(e.target.value);setConfirmation(null)}}/></label>
    <button type="button" className="secondary" disabled={busy||locked||!draft.title||!draft.body} onClick={()=>void act('preview')}>Review recipients</button></>}
    {deliveryEnabled===false&&<p role="status">Message delivery is paused.</p>}
    {deliveryEnabled===null&&<p role="status">Delivery status is unconfirmed. Refresh history to check again.</p>}
    {confirmation&&<div className="card" role="status"><p><strong>{confirmation.count} {confirmation.count===1?'recipient':'recipients'}</strong> · {audienceLabel[draft.audience]||'Selected audience'} · In-app notification</p>
     {draft.email_enabled&&<p>{confirmation.email_count??0} subscribed recipients eligible for email. Others receive in-app notifications only.</p>}
     {schedule&&<p>Send at {clock.format(new Date(schedule))} (London).</p>}
     <button type="button" className="primary" disabled={busy||!confirmation.count||!deliveryEnabled} onClick={()=>void act('send')}>{schedule?'Confirm schedule':'Confirm send'}</button></div>}
    {test&&<article className="preview"><h2>Your test message</h2><strong>{test.title}</strong><p>{test.body}</p></article>}
   </form>
   <div className="card">
    <div className="staff-table-heading"><h2>Drafts and sent history</h2><button type="button" className="secondary" disabled={busy||loading} onClick={()=>setRevision(i=>i+1)}>Refresh history</button></div>
    {loading?<p role="status">Loading messages…</p>:historyError?<div role="alert"><p>{historyError}</p><button className="secondary" type="button" onClick={()=>setRevision(i=>i+1)}>Retry</button></div>:rows.length?rows.map(row=><article className="broadcast-row" key={row.id}><button className="ticket-row" disabled={busy} onClick={()=>choose(row)}><strong>{row.title}</strong><span>{status(row,now)} · {audienceLabel[row.audience]||'Selected audience'}</span>{row.status!=='draft'&&<><span>{row.delivered??0} delivered · {row.opened??0} opened</span>{row.sent_at?<time dateTime={row.sent_at}>Sent {clock.format(new Date(row.sent_at))} (London)</time>:row.scheduled_at&&<time dateTime={row.scheduled_at}>Send time {clock.format(new Date(row.scheduled_at))} (London)</time>}</>}</button>{row.status==='scheduled'&&!row.delivered&&<button className="secondary" disabled={busy} onClick={()=>void act('cancel',row)}>Cancel schedule</button>}</article>):<p>No messages yet.</p>}
   </div>
  </div>
 </section>
}
