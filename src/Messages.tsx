import {useCallback,useEffect,useRef,useState} from 'react'
import {useLocation} from 'react-router-dom'
import {messageAudience} from './message-audience'
import {personalise,recipientIds} from './message-personalization'
import type {RecipientPreview} from './message-personalization'
import {supabase,message} from './api'
import {date as shortDate} from './permissions'
import {SidePanel,useReturnToList} from './SidePanel'
import './companies.css'
import './people.css'
import './billing-layout.css'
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
 const [chosen,setChosen]=useState(''),close=useCallback(()=>setChosen(''),[])
 const locked=draft.status!=='draft'
 const previewTitle=personalise(draft.title,selectedPerson,contextualCompany||selectedCompanyName||undefined)
 const previewBody=personalise(draft.body,selectedPerson,contextualCompany||selectedCompanyName||undefined)
 const tabs:[HistoryTab,string][]=[['compose','New message'],['draft','Drafts'],['scheduled','Scheduled'],['sent','Sent']]
 const filteredRows=rows.filter(r=>view==='draft'?r.status==='draft':view==='scheduled'?r.status==='scheduled':r.status==='sent')
 const opened=view==='sent'||view==='scheduled'?filteredRows.find(r=>r.id===chosen):undefined,{list,remember}=useReturnToList(opened?.id??'')
 const open=(row:Draft)=>{if(row.status==='draft')choose(row);else{remember(row.id);setChosen(row.id)}}
 const chosenCompany=companies.find(c=>c.id===draft.audience_value)
 return <section className="stage-page message-console">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Messages</h1><p>Write to the people and companies using Vimbre</p></div></div>
  <nav className="message-tabs" aria-label="Message views">{tabs.map(([tab,label])=><button key={tab} type="button" className={view===tab?'active':''} aria-current={view===tab?'page':undefined} onClick={()=>{setView(tab);setError('');setNotice('');setChosen('')}}>{label}{tab!=='compose'&&<span>{rows.filter(r=>r.status===tab).length}</span>}</button>)}</nav>
  {error&&<p role="alert" className="stage-error">{error}</p>}{notice&&<p role="status" className="stage-notice">{notice}</p>}
  {view==='compose'?<form ref={form} className="message-composer" onSubmit={e=>{e.preventDefault();void act('save')}}>
    <div className="card message-steps">
    <section className="message-step" aria-labelledby="message-recipients-title">
     <div className="message-step-heading"><h2 id="message-recipients-title">Who gets it</h2></div>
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
       {!contextualCompany&&<div className="message-pick-list">{companies.map(c=><button key={c.id} type="button" aria-pressed={draft.audience_value===c.id} disabled={busy||locked} onClick={()=>{edit('audience_value',c.id);setSelectedCompanyName(c.name)}}>{c.name}</button>)}</div>}
     </div>}
     {role==='owner'&&['person','selected'].includes(draft.audience)&&<fieldset className="message-people">
       <legend>{draft.audience==='selected'?'Choose people':'Choose a person'}</legend>
       <label>Search name, email or company<input aria-label="Search recipients" value={peopleQuery} disabled={busy||locked} onChange={e=>setPeopleQuery(e.target.value)}/></label>
       {draft.audience==='selected'&&<p>{selectedIds.length} selected, up to 100</p>}
       {peopleLoading&&<p role="status">Searching…</p>}{peopleError&&<p role="alert">{peopleError}</p>}
       <div className="message-people-list">{people.map(person=><label key={person.id} className="message-person">
        <input type={draft.audience==='selected'?'checkbox':'radio'} name="message-selected-recipient"
         checked={draft.audience==='selected'?selectedIds.includes(person.id):draft.audience_value===person.id}
         disabled={busy||locked} onChange={()=>draft.audience==='selected'?toggle(person.id):edit('audience_value',person.id)}/>
        <span><strong>{person.full_name}</strong><small>{person.email}, {person.company}</small><small>{person.email_consent==='subscribed'?'Gets emails':person.email_consent==='unsubscribed'?'Unsubscribed from emails':'Has not agreed to emails'}</small></span>
       </label>)}</div>
     </fieldset>}
     {role!=='owner'&&draft.audience==='person'&&<label>Person ID<input required value={draft.audience_value} disabled={busy||locked} onChange={e=>edit('audience_value',e.target.value)}/></label>}
    </section>
    <section className="message-step" aria-labelledby="message-write-title">
     <div className="message-step-heading"><h2 id="message-write-title">What it says</h2></div>
     <label>Title<input required maxLength={120} value={draft.title} disabled={busy||locked} placeholder="A quick update from Vimbre" onChange={e=>edit('title',e.target.value)}/></label>
     <label>Message<textarea ref={bodyInput} rows={7} required maxLength={5000} disabled={busy||locked} value={draft.body} placeholder="Write your message here…" onChange={e=>edit('body',e.target.value)}/></label>
     <div className="message-personalisation"><span>Add their</span><button type="button" disabled={busy||locked} onClick={()=>insertToken('first_name')}>First name</button><button type="button" disabled={busy||locked} onClick={()=>insertToken('company_name')}>Company name</button></div>
    </section>
    <section className="message-step" aria-labelledby="message-delivery-title">
     <div className="message-step-heading"><h2 id="message-delivery-title">How and when</h2></div>
     <p className="message-field-hint">Everyone chosen gets it inside Vimbre.</p>
     {role==='owner'&&<label className="message-email-option"><input type="checkbox" checked={Boolean(draft.email_enabled)} disabled={busy||locked} onChange={e=>edit('email_enabled',e.target.checked)}/><span><strong>Also send an email</strong><small>Only people who agreed to emails will get one, with an unsubscribe link.</small></span></label>}
     <label>When to send<select value={schedule?'later':'now'} disabled={busy||locked} onChange={e=>{if(e.target.value==='now')setSchedule('');else if(!schedule)setSchedule(dateInput(new Date(Date.now()+3600000).toISOString()));setConfirmation(null)}}><option value="now">When I confirm</option><option value="later">Later</option></select></label>
     {schedule&&<label>Scheduled time (your local time)<input type="datetime-local" required min={dateInput(new Date().toISOString())} value={schedule} disabled={busy||locked} onChange={e=>{setSchedule(e.target.value);setConfirmation(null)}}/><small>Confirmation shows the time in London.</small></label>}
     <details className="message-advanced"><summary>More options <span>Type, link and expiry</span></summary>
      <label>Message type<select value={draft.message_type} disabled={busy||locked} onChange={e=>edit('message_type',e.target.value)}>{['announcement','product_update','maintenance','billing','personal_note'].map(x=><option key={x} value={x}>{({announcement:'Announcement',product_update:'Product update',maintenance:'Maintenance',billing:'Billing',personal_note:'Personal note'} as Record<string,string>)[x]}</option>)}</select></label>
      <label>Link to open (optional)<input value={draft.link==='/app/updates'?'':draft.link} placeholder="/app/help" disabled={busy||locked} onChange={e=>edit('link',e.target.value||'/app/updates')} pattern="/app/.*"/><small>Adds a button inside the message.</small></label>
      <label>Stop showing it after<input type="datetime-local" disabled={busy||locked} value={dateInput(draft.expires_at)} onChange={e=>edit('expires_at',e.target.value?new Date(e.target.value).toISOString():'')}/></label>
     </details>
    </section>
    </div>
    <section className="card message-preview-step" aria-labelledby="message-preview-title">
     <div className="message-step-heading"><h2 id="message-preview-title">Preview</h2></div>
     <div className="message-preview-card"><small>{selectedPerson?'Preview for '+selectedPerson.full_name:'Names and companies are filled in for each person'}</small><h3>{previewTitle||'Your message title'}</h3><p>{previewBody||'Your message will appear here.'}</p></div>
     {!confirmation&&<div className="message-action-row"><button type="submit" className="secondary" disabled={busy||locked}>Save draft</button>{role!=='growth'&&<button type="button" className="primary" disabled={busy||locked||!draft.title.trim()||!draft.body.trim()} onClick={()=>void act('preview')}>Preview &amp; send</button>}</div>}
     {deliveryEnabled===false&&<p role="status">Message delivery is paused.</p>}{deliveryEnabled===null&&<p role="status">Delivery status is unconfirmed.</p>}
     {confirmation&&<div className="message-confirmation" role="status"><h3>Ready to {schedule?'schedule':'send'}?</h3>
       <p><strong>{confirmation.count} {confirmation.count===1?'person':'people'}</strong> will get this inside Vimbre ({audienceLabel[draft.audience]||'Selected audience'}).</p>
       {draft.email_enabled&&<p><strong>{confirmation.email_count??0}</strong> of them will also get an email.</p>}
       {schedule&&<p>Scheduled for {clock.format(new Date(schedule))} London time.</p>}
       <div className="message-action-row"><button type="button" className="secondary" disabled={busy} onClick={()=>setConfirmation(null)}>Back to editing</button><button type="button" className="primary" disabled={busy||!confirmation.count||!deliveryEnabled} onClick={()=>void act('send')}>{schedule?'Confirm schedule':'Confirm send'}</button></div>
     </div>}
    </section>
   </form>:<div className={'users-layout'+(opened?' has-person':'')}><section className="users-main" aria-label="Message history"><div className="users-list" ref={list}>
     {loading?<p className="users-message" role="status">Loading messages…</p>:historyError?<div className="users-message" role="alert"><p>{historyError}</p><button className="secondary" type="button" onClick={()=>setRevision(i=>i+1)}>Retry</button></div>:!filteredRows.length?<div className="users-message"><h2>{view==='draft'?'No drafts':view==='scheduled'?'Nothing scheduled':'Nothing sent yet'}</h2><button type="button" className="secondary" onClick={()=>setView('compose')}>Write a message</button></div>
     :<table className="users-table billing-rows"><thead><tr><th scope="col">Message</th><th scope="col">Sent to</th><th scope="col">Status</th>{view==='sent'&&<><th scope="col">Received</th><th scope="col">Opened</th></>}{view!=='draft'&&<th scope="col">Date</th>}</tr></thead><tbody>{filteredRows.map(row=><tr key={row.id} className={row.id===opened?.id?'is-selected':undefined} onClick={e=>{if(!busy&&!(e.target as HTMLElement).closest('button'))open(row)}}><td data-label="Name"><button type="button" className="person-open" data-row={row.id} aria-current={row.id===opened?.id||undefined} disabled={busy} onClick={()=>open(row)}>{row.title||'Untitled'}</button></td><td data-label="Amount">{audienceLabel[row.audience]||'Selected people'}</td><td data-label="Status"><span className={'company-state is-'+(row.status==='sent'?'paying':row.status==='draft'?'other':'trial')}>{status(row,now)}</span></td>{view==='sent'&&<><td data-label="Category">{row.delivered??0}</td><td data-label="Category">{row.opened??0}</td></>}{view!=='draft'&&<td data-label="Date">{(row.sent_at||row.scheduled_at)?shortDate((row.sent_at||row.scheduled_at)!):'Not recorded'}</td>}</tr>)}</tbody></table>}
    </div></section>
    {opened&&<SidePanel key={opened.id} title={opened.title||'Untitled'} detail={status(opened,now)} badge={opened.status==='sent'?'✓':'…'} square onClose={close}>
     <dl><div><dt>Sent to</dt><dd>{audienceLabel[opened.audience]||'Selected people'}</dd></div>{opened.sent_at?<div><dt>Sent</dt><dd>{clock.format(new Date(opened.sent_at))}, London time</dd></div>:opened.scheduled_at&&<div><dt>Goes out</dt><dd>{clock.format(new Date(opened.scheduled_at))}, London time</dd></div>}<div><dt>Received in Vimbre</dt><dd>{opened.delivered??0}</dd></div><div><dt>Opened</dt><dd>{opened.opened??0}</dd></div></dl>
     {role==='owner'&&opened.email_enabled&&deliveryStats[opened.id]&&<section><h3>Email</h3><dl>{([['Delivered',deliveryStats[opened.id].delivered],['Accepted, not confirmed',deliveryStats[opened.id].accepted],['Bounced',deliveryStats[opened.id].bounced],['Failed',deliveryStats[opened.id].failed],['Delayed',deliveryStats[opened.id].deferred]] as const).map(([name,n])=><div key={name}><dt>{name}</dt><dd>{n}</dd></div>)}</dl></section>}
     <section><h3>Message</h3><p className="message-text">{opened.body}</p></section>
     {opened.status==='scheduled'&&!opened.delivered&&<section><button type="button" className="secondary" disabled={busy} onClick={()=>void act('cancel',opened)}>Cancel schedule</button></section>}
    </SidePanel>}
   </div>}
 </section>
}
