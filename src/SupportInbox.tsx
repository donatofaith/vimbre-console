import {useEffect,useRef,useState} from 'react'
import {useLocation} from 'react-router-dom'
import {supabase,message} from './api'
import {SupportAccess}from './SupportAccess'
import {SupportDelivery} from './SupportDelivery'
import {SupportTools} from './SupportTools'
import './stage-one.css'
import './support-layout.css'
type Ticket={id:string;ticket_number:number;company_name:string;customer_name:string;customer_email:string;subject:string;category:string;priority:string;status:string;assigned_staff:string|null;created_at:string;updated_at:string;first_reply_at:string|null;spam_at:string|null;archived_at:string|null;tags?:string[]}
type Entry={id:string;sender_kind:string;body:string;created_at:string}
type Detail={ticket:Ticket;messages:Entry[];notes:{id:string;body:string;created_at:string}[];delivery?:{message_id:string;status:string}[]}
type Draft={reply:string;note:string;request:string;requestBody:string}
const blank=():Draft=>({reply:'',note:'',request:crypto.randomUUID(),requestBody:''})
const labels:Record<string,string>={new:'Needs reply',open:'Needs reply',waiting_customer:'Reply sent',resolved:'Closed'}
const queues=[{id:'active',label:'Needs reply'},{id:'waiting_customer',label:'Reply sent'},{id:'resolved',label:'Closed'},{id:'spam',label:'Spam'},{id:'archived',label:'Archived'},{id:'all',label:'All requests'}] as const
const inQueue=(ticket:Ticket,queue:string)=>queue==='spam'?Boolean(ticket.spam_at&&!ticket.archived_at):queue==='archived'?Boolean(ticket.archived_at):ticket.spam_at||ticket.archived_at?false:queue==='all'?true:queue==='active'?['new','open'].includes(ticket.status):ticket.status===queue
const stamp=(s:string)=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(s))
async function call(action:string,payload:Record<string,unknown>={}){try{const {data,error}=await supabase.rpc('console_support_actions',{p_action:action,p_payload:payload});return error?{ok:false,code:'unavailable'}:data}catch{return {ok:false,code:'unavailable'}}}
async function callTriage(action:string,payload:Record<string,unknown>={}){try{const {data,error}=await supabase.rpc('console_support_triage',{p_action:action,p_payload:payload});return error?{ok:false,code:'unavailable'}:data}catch{return {ok:false,code:'unavailable'}}}
export function SupportPage({role}:{role:string}){
 const location=useLocation()
 useEffect(()=>{const ticket=new URLSearchParams(location.search).get('ticket');if(ticket&&/^[a-f0-9-]{36}$/i.test(ticket)){setSelected(ticket);setMode('reply');setDetailsOpen(false);setNotice('');setThreadError('')}},[location.search])
 const [rows,setRows]=useState<Ticket[]>([]),[selected,setSelected]=useState(''),[detail,setDetail]=useState<Detail|null>(null),[loading,setLoading]=useState(true),[loadingThread,setLoadingThread]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[threadError,setThreadError]=useState(''),[notice,setNotice]=useState(''),[filter,setFilter]=useState('active'),[search,setSearch]=useState(''),[revision,setRevision]=useState(0),[detailsOpen,setDetailsOpen]=useState(false),[mode,setMode]=useState<'reply'|'note'>('reply'),[drafts,setDrafts]=useState<Record<string,Draft>>({})
 const sending=useRef(false),end=useRef<HTMLDivElement>(null),canReply=['owner','support'].includes(role),draft=drafts[selected]||blank()
 function change(patch:Partial<Draft>){setDrafts(current=>({...current,[selected]:{...(current[selected]||blank()),...patch}}))}
 useEffect(()=>{
  let live=true
  let pending=false
  async function refresh(showLoading=false){
   if(pending||(!showLoading&&(document.visibilityState!=='visible'||sending.current)))return
   pending=true
   if(showLoading)setLoading(true)
   const result=await callTriage('list')
   pending=false
   if(!live)return
   if(result?.ok){
    setRows(result.data)
    setError('')
   }else{
    setError(message(result?.code||'unavailable'))
   }
   setLoading(false)
  }
  const check=()=>{void refresh()}
  void refresh(true)
  const timer=window.setInterval(check,60000)
  document.addEventListener('visibilitychange',check)
  return()=>{
   live=false
   window.clearInterval(timer)
   document.removeEventListener('visibilitychange',check)
  }
 },[revision])
 useEffect(()=>{if(!selected){setDetail(null);return}let live=true;setLoadingThread(true);setThreadError('');setDetail(null);void call('support_detail',{ticket_id:selected}).then(r=>{if(!live)return;if(r?.ok)setDetail(r.data);else setThreadError(message(r?.code||'unavailable'));setLoadingThread(false)});return()=>{live=false}},[selected,revision])
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'})},[detail?.messages.length,selected])
 async function update(payload:Record<string,unknown>){if(sending.current)return;sending.current=true;setBusy(true);setThreadError('');try{const r=await call('support_update',{ticket_id:selected,...payload});if(!r?.ok){setThreadError(message(r?.code||'unavailable'));return}setNotice('Ticket updated.');setRevision(n=>n+1)}finally{sending.current=false;setBusy(false)}}
 async function triage(action:'spam'|'archive'|'restore'){if(!selected||sending.current)return;sending.current=true;setBusy(true);setThreadError('');setNotice('');try{const r=await callTriage(action,{ticket_id:selected});if(!r?.ok){setThreadError(message(r?.code||'unavailable'));return}setNotice(action==='spam'?'Ticket moved to Spam.':action==='archive'?'Ticket archived.':'Ticket restored to the regular queue.');setRevision(n=>n+1)}finally{sending.current=false;setBusy(false)}}
 async function send(){const body=(mode==='reply'?draft.reply:draft.note).trim();if(!body||!detail||detail.ticket.id!==selected||sending.current)return;const id=selected,action=mode;const request=draft.requestBody===body?draft.request:crypto.randomUUID();change({request,requestBody:body});sending.current=true;setBusy(true);setThreadError('');setNotice('');try{const r=await call(action==='reply'?'support_reply':'support_note',{ticket_id:id,body,request_id:request});if(!r?.ok){setThreadError(message(r?.code||'unavailable'));return}setDrafts(current=>({...current,[id]:{...(current[id]||blank()),[action]:'',request:crypto.randomUUID(),requestBody:''}}));setNotice(action==='reply'?'Reply sent.':'Private note saved.');setRevision(n=>n+1)}finally{sending.current=false;setBusy(false)}}
 const query=search.trim().toLowerCase()
 const requestNumber=/^#(\d+)$/.exec(query)?.[1]
 const visible=rows.filter(ticket=>{
  if(!inQueue(ticket,filter))return false
  if(requestNumber)return String(ticket.ticket_number)===requestNumber
  return [ticket.subject,ticket.company_name,ticket.customer_name,String(ticket.ticket_number)].join(' ').toLowerCase().includes(query)
 })
 const counts=Object.fromEntries(queues.map(queue=>[queue.id,rows.filter(ticket=>inQueue(ticket,queue.id)).length]))
 const nextRequest=rows.find(ticket=>inQueue(ticket,'active'))
 const choose=(id:string)=>{setSelected(id);setMode('reply');setDetailsOpen(false);setNotice('');setThreadError('')}
 return <section className="support-console"><div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Support</h1><p className="support-heading-note">Find customer requests and follow up in one place.</p></div><button className="secondary" disabled={busy||loading} onClick={()=>setRevision(n=>n+1)}>Refresh</button></div>{error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="support-feedback" role="status">{notice}</p>}
 <div className={'support-desk'+(selected?' has-conversation':'')}><aside className="support-requests" aria-label="Customer requests"><div className="support-list-controls"><h2>Customer requests</h2><div className="support-queues" role="group" aria-label="Request queues">{queues.map(queue=><button key={queue.id} type="button" aria-pressed={filter===queue.id} onClick={()=>setFilter(queue.id)}><span>{queue.label}</span>{!loading&&!error&&<strong>{counts[queue.id]}</strong>}</button>)}</div><label className="sr-only" htmlFor="support-search">Search requests</label><input id="support-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name, subject or request number"/></div>
 <div className="support-request-list" aria-busy={loading}>{loading&&!rows.length?<p role="status">Loading requests…</p>:visible.length?visible.map(t=><button key={t.id} className={'support-request'+(selected===t.id?' is-current':'')} aria-current={selected===t.id?'true':undefined} disabled={busy} onClick={()=>choose(t.id)}><span className="support-request-meta"><span>#{t.ticket_number}</span><span className={'status status-'+(t.archived_at?'archived':t.spam_at?'spam':t.status)}>{t.archived_at?'Archived':t.spam_at?'Spam':labels[t.status]||t.status}</span></span><strong>{t.subject}</strong><span>{t.customer_name} · {t.company_name}</span><time dateTime={t.updated_at}>{stamp(t.updated_at)}</time></button>):<div className="support-list-empty"><p>{error?'Refresh to try loading requests again.':query?'No requests match your search.':filter==='active'?'No requests need a reply.':'No requests in this queue.'}</p>{!error&&query&&<button type="button" className="secondary" onClick={()=>setSearch('')}>Clear search</button>}{!error&&!query&&filter!=='all'&&rows.length>0&&<button type="button" className="secondary" onClick={()=>setFilter('all')}>View all requests</button>}</div>}</div></aside>
 <div className={'support-conversation'+(detailsOpen?' details-open':'')}>{!selected?<div className="support-welcome"><h2>Choose a request to open</h2><p>Start with Needs reply, or use search to find a customer conversation.</p>{nextRequest&&!error&&<button type="button" className="primary" onClick={()=>{setFilter('active');setSearch('');choose(nextRequest.id)}}>Open next request</button>}</div>:<><div className="support-conversation-heading"><button className="secondary support-back" disabled={busy} onClick={()=>choose('')} aria-label="Back to messages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg></button><div><span className="eyebrow">Request #{detail?.ticket.ticket_number??rows.find(t=>t.id===selected)?.ticket_number}</span><h2>{detail?.ticket.subject??rows.find(t=>t.id===selected)?.subject}</h2><p>{detail?.ticket.customer_name??rows.find(t=>t.id===selected)?.customer_name}</p></div><button className="secondary support-details-toggle" aria-label={detailsOpen?'Close details':'Conversation info'} disabled={busy||!detail} aria-expanded={detailsOpen} onClick={()=>setDetailsOpen(!detailsOpen)}><span>{detailsOpen?'Close details':'Conversation info'}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg></button></div>
 {threadError&&<div className="support-thread-error"><p role="alert" className="error">{threadError}</p>{!detail&&<button className="secondary" onClick={()=>setRevision(n=>n+1)}>Retry conversation</button>}</div>}
 {detailsOpen&&detail&&<section className="support-ticket-details" aria-label="Conversation info"><dl><div className="support-full-subject"><dt>Subject</dt><dd>{detail.ticket.subject}</dd></div><div><dt>Company</dt><dd>{detail.ticket.company_name}</dd></div><div><dt>Email</dt><dd>{detail.ticket.customer_email}</dd></div><div><dt>Received</dt><dd>{stamp(detail.ticket.created_at)}</dd></div><div><dt>First reply</dt><dd>{detail.ticket.first_reply_at?stamp(detail.ticket.first_reply_at):'Awaiting reply'}</dd></div></dl>{canReply&&<div className="ticket-controls"><label>Priority<select value={detail.ticket.priority} disabled={busy} onChange={e=>void update({priority:e.target.value})}>{['low','normal','high','urgent'].map(p=><option key={p} value={p}>{p[0].toUpperCase()+p.slice(1)}</option>)}</select></label><button className="secondary" disabled={busy} onClick={()=>void update({assign_to_me:true})}>Assign to me</button></div>}{canReply&&<div className="ticket-controls support-triage-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>void triage(detail.ticket.spam_at?'restore':'spam')}>{detail.ticket.spam_at?'Restore ticket':'Move to spam'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>void triage(detail.ticket.archived_at?'restore':'archive')}>{detail.ticket.archived_at?'Restore from archive':'Archive ticket'}</button></div>}{detail.ticket.tags?.length?<p>Tags: {detail.ticket.tags.join(', ')}</p>:null}{canReply&&Boolean(detail.ticket.customer_email)&&<SupportDelivery key={selected+'delivery'} ticket={selected}/>} {canReply&&<SupportAccess key={selected+'access'} ticket={selected}/>} <SupportTools key={selected} area="details" ticket={selected} role={role} useReply={body=>change({reply:body})} changed={()=>setRevision(n=>n+1)}/>{canReply&&<div className="ticket-notes"><h3>Private notes</h3>{detail.notes.length?detail.notes.map(n=><p key={n.id}>{n.body}<small>{stamp(n.created_at)}</small></p>):<p>No private notes.</p>}</div>}</section>}
 {loadingThread?<div className="support-welcome" role="status">Loading conversation…</div>:detail&&<><div className="support-message-stream" role="region" aria-label="Customer conversation" tabIndex={0}>{detail.messages.map(m=><article className={'support-bubble '+(m.sender_kind==='staff'?'from-staff':'from-customer')} key={m.id}><div className="support-bubble-meta"><strong>{m.sender_kind==='staff'?'Vimbre Support':detail.ticket.customer_name}</strong><time dateTime={m.created_at}>{stamp(m.created_at)}</time></div><p>{m.body}</p>{detail.delivery?.find(d=>d.message_id===m.id)&&<small>Email: {({pending:'Queued',sending:'Sending',accepted:'Accepted by email provider',failed:'Not sent'} as Record<string,string>)[detail.delivery.find(d=>d.message_id===m.id)?.status??'']??'Status unavailable'}</small>}</article>)}<div ref={end}/></div>{canReply?<form className={'support-composer'+(mode==='note'?' is-note':'')} onSubmit={e=>{e.preventDefault();void send()}}><div className="support-compose-toolbar"><div className="support-compose-modes"><button type="button" aria-pressed={mode==='reply'} disabled={busy} onClick={()=>setMode('reply')}>Reply</button><button type="button" aria-pressed={mode==='note'} disabled={busy} onClick={()=>setMode('note')}>Private note</button></div>{mode==='reply'&&<SupportTools area="composer" ticket={selected} role={role} useReply={body=>change({reply:body})} changed={()=>{}}/>}</div><label className="sr-only" htmlFor="support-compose">{mode==='reply'?'Reply to customer':'Private staff note'}</label><textarea id="support-compose" disabled={busy} rows={3} maxLength={mode==='reply'?10000:5000} value={mode==='reply'?draft.reply:draft.note} onChange={e=>change(mode==='reply'?{reply:e.target.value}:{note:e.target.value})} placeholder={mode==='reply'?'Write your reply…':'Write a note for staff…'}/><div className="support-compose-footer"><small>{mode==='reply'?(detail.ticket.customer_email?'Replies appear in Vimbre. Email notifications are queued separately.':'Replies appear in the visitor’s website chat.'):'Visible to staff only.'}</small><button className="primary" disabled={busy||!(mode==='reply'?draft.reply:draft.note).trim()}>{busy?'Sending…':mode==='reply'?'Send reply':'Add private note'}</button></div></form>:<p className="support-readonly">You can read this conversation. Replies are handled by Support.</p>}</>}
 </>}</div></div></section>
}
