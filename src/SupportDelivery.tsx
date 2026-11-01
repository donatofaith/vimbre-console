import {useEffect,useRef,useState} from 'react'
import {message,supabase} from './api'
type Report={sent_at:string;events:{status:string;at:string}[]}
const labels:Record<string,string>={request:'Accepted by email provider',requests:'Accepted by email provider',sent:'Sent by email provider',delivered:'Accepted by recipient mail server',deferred:'Delivery delayed',blocked:'Email blocked',invalid:'Invalid recipient address',invalid_email:'Invalid recipient address',error:'Delivery error',hardBounce:'Delivery failed',hard_bounce:'Delivery failed',softBounce:'Temporary delivery failure',soft_bounce:'Temporary delivery failure',spam:'Reported as spam'}
const stamp=(value:string)=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(value))
export function SupportDelivery({ticket}:{ticket:string}){
 const [reports,setReports]=useState<Report[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[limited,setLimited]=useState(false)
 const live=useRef(true),pending=useRef(false)
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[])
 async function check(){
  if(pending.current)return
  pending.current=true;setBusy(true);setError('');setReports(null)
  try{
   const result=await supabase.functions.invoke('console-support-delivery',{body:{ticket_id:ticket}})
   let data=result.data
   if(result.error?.context instanceof Response){try{data=await result.error.context.json()}catch{/* Use the unavailable message below. */}}
   if(!live.current)return
   if(!data?.ok){setError(['access_denied','mfa_required','session_expired','rate_limited'].includes(data?.code)?message(data.code):'Email delivery details are unavailable. Ask an Owner to check Brevo.');return}
   setReports(data.data.reports);setLimited(Boolean(data.data.limited))
  }catch{if(live.current)setError('Email delivery details could not be loaded. Please retry.')}
  finally{pending.current=false;if(live.current)setBusy(false)}
 }
 return <section className="support-delivery" aria-labelledby="support-delivery-title"><div className="support-delivery-heading"><h3 id="support-delivery-title">Email delivery</h3><button className="secondary" disabled={busy} onClick={()=>void check()}>{busy?'Checking…':reports?'Check again':'Check email delivery'}</button></div>{busy&&<p role="status">Checking recent notifications…</p>}{error&&<p className="error" role="alert">{error}</p>}{reports!==null&&<div role="status">{reports.length?reports.map((report,index)=><div className="support-delivery-report" key={report.sent_at+index}><strong>Notification · {stamp(report.sent_at)}</strong>{report.events.length?<ul>{report.events.map((event,index)=><li key={event.at+event.status+index}><span>{labels[event.status]||'Delivery status unavailable'}</span><time dateTime={event.at}>{stamp(event.at)}</time></li>)}</ul>:<p>No delivery event has been recorded yet.</p>}</div>):<p>No matching email was found in this check.</p>}{limited&&<p>Only the most recent notifications are shown.</p>}</div>}<p className="support-delivery-help">Shows recent notifications from the last 30 days. Delivery to a mail server does not confirm inbox placement.</p></section>
}
