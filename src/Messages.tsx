import {useEffect,useRef,useState} from 'react'
import {useLocation} from 'react-router-dom'
import {messageAudience} from './message-audience'
import {personalise,recipientIds} from './message-personalization'
import type {RecipientPreview} from './message-personalization'
import {supabase,message} from './api'
import './messages.css'

type Draft={id:string;title:string;body:string;message_type:string;audience:string;audience_value:string;link:string;expires_at:string;status:string;revision:number;email_enabled?:boolean;delivered?:number;opened?:number;scheduled_at?:string|null;sent_at?:string|null}
type Confirm={count:number;revision:number;email_count?:number}
type CompanyOption={id:string;name:string}
type DeliverySummary={broadcast_id:string;total:number;delivered:number;bounced:number;failed:number;deferred:number;accepted:number;pending:number}
type HistoryTab='compose'|'draft'|'scheduled'|'sent'
const clock=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'})
const audienceLabel:Record<string,string>={everyone:'Everyone',admins:'HR admins',plan:'One plan',company:'One company',person:'One person',selected:'Selected people'}
const fresh=():Draft=>({id:crypto.randomUUID(),title:'',body:'',message_type:'announcement',audience:'everyone',audience_value:'',link:'/app/updates',expires_at:'',status:'draft',revision:1,email_enabled:false})
async function call(action:string,payload:Record<string,unknown>={}){
 try {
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
function dateInput(value:string){
 if(!value||!Number.isFinite(Date.parse(value)))return ''
 const date=new Date(value)
 return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
export function MessagesPage({role}:{role:string}){
 const location=useLocation()
 const starting=()=>({...fresh(),...messageAudience(role,location.search)})
 const [draft,setDraft]=useState<Draft>(starting)
 const [rows,setRows]=useState<Draft[]>([])
 const [deliveryStats,setDeliveryStats]=useState<Record<string,DeliverySummary>>({})
 const [view,setView]=useState<HistoryTab>('compose')
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[historyError,setHistoryError]=useState('')
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[schedule,setSchedule]=useState('')
 const [revision,setRevision]=useState(0),[confirmation,setConfirmation]=useState<Confirm|null>(null)
 const [deliveryEnabled,setDeliveryEnabled]=useState<boolean|null>(null)
 const [people,setPeople]=useState<RecipientPreview[]>([]),[peopleQuery,setPeopleQuery]=useState('')
 const [peopleLoading,setPeopleLoading]=useState(false),[peopleError,setPeopleError]=useState('')
 const [companies,setCompanies]=useState<CompanyOption[]>([]),[companyQuery,setCompanyQuery]=useState(''),[companyLoading,setCompanyLoading]=useState(false)
 const [companyError,setCompanyError]=useState(''),[selectedCompanyName,setSelectedCompanyName]=useState('')
 const pending=useRef(false),form=useRef<HTMLFormElement>(null),bodyInput=useRef<HTMLTextAreaElement>(null)
 const contextualCompany=draft.audience==='company'&&draft.audience_value===new URLSearchParams(location.search).get('company')&&typeof location.state?.companyName==='string'?location.state.companyName:null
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
  void Promise.resolve(supabase.rpc('console_marketing_delivery_summary')).then(({data,error})=>{
   if(!active||error||!data?.ok||!Array.isArray(data.data))return
   setDeliveryStats(Object.fromEntries((data.data as DeliverySummary[]).map(item=>[item.broadcast_id,item])))
  }).catch(()=>{})
  return()=>{active=false}
 },[role,revision])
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
 useEffect(()=>{
  if(!['owner','customer_success'].includes(role)||draft.audience!=='company')return
  let active=true
  const timeout=setTimeout(()=>{
   setCompanyLoading(true);setCompanyError('')
   void Promise.resolve(supabase.rpc('console_company_workspace',{p_search:companyQuery.trim(),p_page:0})).then(({data,error})=>{
    if(!active)return
    if(error||!data?.ok||!Array.isArray(data.data))setCompanyError('Companies could not be loaded. Try another search.')
    else setCompanies((data.data as CompanyOption[]).filter(c=>typeof c.id==='string'&&typeof c.name==='string'))
    setCompanyLoading(false)
   }).catch(()=>{if(active){setCompanyError('Companies could not be loaded.');setCompanyLoading(false)}})
  },250)
  return()=>{active=false;clearTimeout(timeout)}
 },[role,draft.audience,companyQuery])
 function choose(next:Draft){setDraft(next);setSchedule(next.status==='scheduled'&&next.scheduled_at?dateInput(next.scheduled_at):'');setConfirmation(null);setNotice('');setError('');setView('compose')}
 function edit(key:keyof Draft,value:string|boolean){setDraft(d=>({...d,[key]:value}));setConfirmation(null);setNotice('')}
 function chooseAudience(audience:string){
  setDraft(d=>({...d,audience,audience_value:''}))
  setSelectedCompanyName('');setPeopleQuery('');setCompanyQuery('');setConfirmation(null);setError('')
 }
 function toggle(id:string){
  const ids=new Set(selectedIds)
  if(ids.has(id))ids.delete(id);else if(ids.size<100)ids.add(id)
  edit('audience_value',[...ids].join(','))
 }
 function insertToken(token:'first_name'|'company_name'){
  const element=bodyInput.current
  if(!element)return
  const start=element.selectionStart??draft.body.length,end=element.selectionEnd??start
  const addition='{'+token+'}'
  edit('body',draft.body.slice(0,start)+addition+draft.body.slice(end))
  requestAnimationFrame(()=>{element.focus();element.setSelectionRange(start+addition.length,start+addition.length)})
 }
 async function save(){
  const result=await call('save',{...draft,ticket_id:new URLSearchParams(location.search).get('ticket')})
  if(!result.ok||!result.data)throw Error(result.code==='invalid_input'?'Check the title, message, recipient selection and optional button link.':result.code||'unavailable')
  setDraft(result.data as Draft);setRevision(i=>i+1)
  return result.data as Draft
 }
 async function act(action:'save'|'preview'|'send'|'cancel',target=draft){
  if(pending.current||((action==='preview'||action==='save')&&!form.current?.reportValidity()))return
  if((action==='preview'||action==='save')&&draft.audience==='selected'&&!selectedIds.length){setError('Select at least one person.');return}
  if((action==='preview'||action==='save')&&draft.audience==='company'&&!draft.audience_value){setError('Choose a company first.');return}
  if((action==='preview'||action==='save')&&draft.audience==='person'&&!draft.audience_value){setError('Choose a person first.');return}
  pending.current=true;setBusy(true);setError('');setNotice('')
  try{
   if(action==='save'){await save();setNotice('Draft saved. Nobody has been notified.');return}
   let current=target
   if(action==='preview')current=await save()
   const result=await call(action,{id:current.id,...(action==='send'?{...confirmation,scheduled_at:schedule?new Date(schedule).toISOString():null}:{})})
   if(!result.ok)throw Error(result.code||'unavailable')
   if(action==='preview')setConfirmation(result.data as Confirm)
   else {
    setNotice(action==='cancel'?'Scheduled message cancelled.':schedule?'Message scheduled.':'Message queued for delivery.')
    setConfirmation(null);setSchedule('');setDraft(starting());setView('compose');setRevision(i=>i+1)
   }
  }catch(e){setError(e instanceof Error&&e.message==='conflict'?'The recipient list or draft has changed. Preview again.':message(e instanceof Error?e.message:'unavailable'))}
  finally{pending.current=false;setBusy(false)}
 }
 const locked=draft.status!=='draft'
 const previewTitle=personalise(draft.title,selectedPerson,contextualCompany||selectedCompanyName||undefined)
 const previewBody=personalise(draft.body,selectedPerson,contextualCompany||selectedCompanyName||undefined)
 const tabs:[HistoryTab,string][]=[['compose','New message'],['draft','Drafts'],['scheduled','Scheduled'],['sent','Sent']]
 const filteredRows=rows.filter(r=>view==='draft'?r.status==='draft':view==='scheduled'?r.status==='scheduled':r.status==='sent')
 const chosenCompany=companies.find(c=>c.id===draft.audience_value)
 return <section className="stage-page message-console">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Messages to users</h1><p>Choose who receives your message, write it, then preview and send.</p></div></div>
  <nav className="message-tabs" aria-label="Message views">{tabs.map(([tab,label])=><button key={tab} type="button" className={view===tab?'active':''} aria-current={view===tab?'page':undefined} onClick={()=>{setView(tab);setError('');setNotice('')}}>{label}{tab!=='compose'&&<span>{rows.filter(r=>r.status===tab).length}</span>}</button>)}</nav>
  {error&&<p role="alert" className="stage-error">{error}</p>}{notice&&<p role="status" className="stage-notice">{notice}</p>}
  {view==='compose'?<form ref={form} className="card message-composer" onSubmit={e=>{e.preventDefault();void act('save')}}>
    <section className="message-step" aria-labelledby="message-recipients-title">
     <div className="message-step-heading"><span className="message-step-num">1</span><div><h2 id="message-recipients-title">Who are you messaging?</h2><p>Target a company, specific people, a plan or everyone.</p></div></div>
     <label>Recipients<select value={draft.audience} disabled={busy||locked||['support','customer_success'].includes(role)} onChange={e=>chooseAudience(e.target.value)}>
      {role!=='support'&&role!=='customer_success'&&<><option value="everyone">Everyone</option><option value="company">One company</option><option value="selected" disabled={role!=='owner'}>Select people</option><option value="person">One person</option><option value="plan">One plan</option><option value="admins">HR admins</option></>}
      {role==='customer_success'&&<option value="company">One company</option>}
      {role==='support'&&<option value="person">One person</option>}
     </select></label>
     {draft.audience==='plan'&&<label>Plan<select value={draft.audience_value} required disabled={busy||locked} onChange={e=>edit('audience_value',e.target.value)}><option value="">Choose a plan</option>{['Free','Starter','Growth','Business','Enterprise'].map(p=><option key={p} value={p.toLowerCase()}>{p}</option>)}</select></label>}
     {draft.audience==='company'&&<div className="message-picker">
       <label>Find a company<input placeholder="Search companies by name" value={companyQuery} disabled={busy||locked} onChange={e=>setCompanyQuery(e.target.value)}/></label>
       {companyLoading&&<p role="status">Searching companies…</p>}{companyError&&<p role="alert">{companyError}</p>}
       {draft.audience_value&&<p className="message-selection">Selected: <strong>{chosenCompany?.name||selectedCompanyName||contextualCompany||'Company selected'}</strong></p>}
       {!contextualCompany&&<div className="message-pick-list">{companies.map(c=><button key={c.id} type="button" aria-pressed={draft.audience_value===c.id} disabled={busy||locked} onClick={()=>{edit('audience_value',c.id);setSelectedCompanyName(c.name)}}>{c.name}{draft.audience_value===c.id?' ✓':''}</button>)}</div>}
     </div>}
     {role==='owner'&&['person','selected'].includes(draft.audience)&&<fieldset className="message-people">
       <legend>{draft.audience==='selected'?'Choose people':'Choose a person'}</legend>
       <label>Search name, email or company<input aria-label="Search recipients" value={peopleQuery} disabled={busy||locked} onChange={e=>setPeopleQuery(e.target.value)}/></label>
       {draft.audience==='selected'&&<p>{selectedIds.length} selected · up to 100 people per message</p>}
       {peopleLoading&&<p role="status">Searching…</p>}{peopleError&&<p role="alert">{peopleError}</p>}
       <div className="message-people-list">{people.map(person=><label key={person.id} className="message-person">
        <input type={draft.audience==='selected'?'checkbox':'radio'} name="message-selected-recipient"
         checked={draft.audience==='selected'?selectedIds.includes(person.id):draft.audience_value===person.id}
         disabled={busy||locked} onChange={()=>draft.audience==='selected'?toggle(person.id):edit('audience_value',person.id)}/>
        <span><strong>{person.full_name}</strong><small>{person.email} · {person.company}</small><small>Email: {person.email_consent==='subscribed'?'Subscribed':person.email_consent==='unsubscribed'?'Unsubscribed':'Not subscribed'}</small></span>
       </label>)}</div>
     </fieldset>}
     {role!=='owner'&&draft.audience==='person'&&<label>Person ID<input required value={draft.audience_value} disabled={busy||locked} onChange={e=>edit('audience_value',e.target.value)}/></label>}
    </section>
    <section className="message-step" aria-labelledby="message-write-title">
     <div className="message-step-heading"><span className="message-step-num">2</span><div><h2 id="message-write-title">Write your message</h2><p>Personalisation is applied separately for each recipient when delivered.</p></div></div>
     <label>Title<input required maxLength={120} value={draft.title} disabled={busy||locked} placeholder="A quick update from Vimbre" onChange={e=>edit('title',e.target.value)}/></label>
     <label>Message<textarea ref={bodyInput} rows={7} required maxLength={5000} disabled={busy||locked} value={draft.body} placeholder="Write your message here…" onChange={e=>edit('body',e.target.value)}/></label>
     <div className="message-personalisation"><span>Insert personalisation:</span><button type="button" disabled={busy||locked} onClick={()=>insertToken('first_name')}>{'{first_name}'}</button><button type="button" disabled={busy||locked} onClick={()=>insertToken('company_name')}>{'{company_name}'}</button></div>
     <p className="message-field-hint">You can also type these placeholders in the title. They’ll use each recipient’s real name and company.</p>
    </section>
    <section className="message-step" aria-labelledby="message-delivery-title">
     <div className="message-step-heading"><span className="message-step-num">3</span><div><h2 id="message-delivery-title">Delivery</h2><p>Choose how and when the message reaches recipients.</p></div></div>
     <p className="message-channel">✓ In-app notification <span>All matching active recipients</span></p>
     {role==='owner'&&<label className="message-email-option"><input type="checkbox" checked={Boolean(draft.email_enabled)} disabled={busy||locked} onChange={e=>edit('email_enabled',e.target.checked)}/><span><strong>Also email subscribed recipients</strong><small>Only users who opted in will receive Brevo emails, each with an Unsubscribe link.</small></span></label>}
     <label>When to send<select value={schedule?'later':'now'} disabled={busy||locked} onChange={e=>{if(e.target.value==='now')setSchedule('');else if(!schedule)setSchedule(dateInput(new Date(Date.now()+3600000).toISOString()));setConfirmation(null)}}><option value="now">As soon as I confirm</option><option value="later">Schedule for later</option></select></label>
     {schedule&&<label>Scheduled time (your local time)<input type="datetime-local" required min={dateInput(new Date().toISOString())} value={schedule} disabled={busy||locked} onChange={e=>{setSchedule(e.target.value);setConfirmation(null)}}/><small>Confirmation shows the time in London.</small></label>}
     <details className="message-advanced"><summary>Advanced options <span>Message type, optional button link, expiry</span></summary>
      <label>Message type<select value={draft.message_type} disabled={busy||locked} onChange={e=>edit('message_type',e.target.value)}>{['announcement','product_update','maintenance','billing','personal_note'].map(x=><option key={x} value={x}>{({announcement:'Announcement',product_update:'Product update',maintenance:'Maintenance',billing:'Billing',personal_note:'Personal note'} as Record<string,string>)[x]}</option>)}</select></label>
      <label>Optional action link<input value={draft.link==='/app/updates'?'':draft.link} placeholder="e.g. /app/help" disabled={busy||locked} onChange={e=>edit('link',e.target.value||'/app/updates')} pattern="/app/.*"/><small>The notification always opens the message. This link adds an optional action in the full message.</small></label>
      <label>Expires at<input type="datetime-local" disabled={busy||locked} value={dateInput(draft.expires_at)} onChange={e=>edit('expires_at',e.target.value?new Date(e.target.value).toISOString():'')}/></label>
     </details>
    </section>
    <section className="message-step message-preview-step" aria-labelledby="message-preview-title">
     <div className="message-step-heading"><span className="message-step-num">4</span><div><h2 id="message-preview-title">Preview and send</h2><p>Review how it looks before sending it.</p></div></div>
     <div className="message-preview-card"><small>{selectedPerson?'Preview for '+selectedPerson.full_name:'Example preview · names and companies are filled in for each user'}</small><h3>{previewTitle||'Your message title'}</h3><p>{previewBody||'Your message will appear here.'}</p></div>
     <div className="message-action-row"><button type="submit" className="secondary" disabled={busy||locked}>Save draft</button>{role!=='growth'&&<button type="button" className="primary" disabled={busy||locked||!draft.title.trim()||!draft.body.trim()} onClick={()=>void act('preview')}>Preview &amp; send</button>}</div>
     <p className="message-field-hint">Save draft never sends anything. Preview &amp; send shows one final recipient and delivery confirmation.</p>
     {deliveryEnabled===false&&<p role="status">Message delivery is paused.</p>}{deliveryEnabled===null&&<p role="status">Delivery status is unconfirmed.</p>}
     {confirmation&&<div className="message-confirmation" role="status"><h3>Ready to {schedule?'schedule':'send'}?</h3>
       <p><strong>{confirmation.count} {confirmation.count===1?'person':'people'}</strong> will receive an in-app message ({audienceLabel[draft.audience]||'Selected audience'}).</p>
       {draft.email_enabled&&<p><strong>{confirmation.email_count??0}</strong> explicitly subscribed recipients are eligible for email. Unsubscribed recipients are excluded from email.</p>}
       {schedule&&<p>Scheduled for {clock.format(new Date(schedule))} (London).</p>}
       <div className="message-action-row"><button type="button" className="secondary" disabled={busy} onClick={()=>setConfirmation(null)}>Back to editing</button><button type="button" className="primary" disabled={busy||!confirmation.count||!deliveryEnabled} onClick={()=>void act('send')}>{schedule?'Confirm schedule':'Confirm send'}</button></div>
     </div>}
    </section>
   </form>:<section className="card message-history" aria-label="Message history">
     <div className="staff-table-heading"><h2>{view==='draft'?'Saved drafts':view==='scheduled'?'Scheduled messages':'Sent messages'}</h2><button type="button" className="secondary" disabled={busy||loading} onClick={()=>setRevision(i=>i+1)}>Refresh</button></div>
     {loading?<p role="status">Loading messages…</p>:historyError?<div role="alert"><p>{historyError}</p><button className="secondary" type="button" onClick={()=>setRevision(i=>i+1)}>Retry</button></div>:filteredRows.length?filteredRows.map(row=><article className="broadcast-row" key={row.id}><button type="button" className="ticket-row" disabled={busy} onClick={()=>choose(row)}><strong>{row.title}</strong><span>{status(row,now)} · {audienceLabel[row.audience]||'Selected audience'}</span>{row.status!=='draft'&&<><span>{row.delivered??0} in-app delivered · {row.opened??0} opened</span>{role==='owner'&&row.email_enabled&&deliveryStats[row.id]&&<span className="message-email-delivery">Email: {deliveryStats[row.id].delivered} delivered · {deliveryStats[row.id].accepted} accepted (unconfirmed) · {deliveryStats[row.id].bounced} bounced · {deliveryStats[row.id].failed} failed{deliveryStats[row.id].deferred>0?' · '+deliveryStats[row.id].deferred+' delayed':''}</span>}{row.sent_at?<time dateTime={row.sent_at}>Sent {clock.format(new Date(row.sent_at))} (London)</time>:row.scheduled_at&&<time dateTime={row.scheduled_at}>Scheduled for {clock.format(new Date(row.scheduled_at))} (London)</time>}</>}</button>{row.status==='scheduled'&&!row.delivered&&<button type="button" className="secondary" disabled={busy} onClick={()=>void act('cancel',row)}>Cancel schedule</button>}</article>):<p>No {view} messages yet.</p>}
   </section>}
 </section>
}
