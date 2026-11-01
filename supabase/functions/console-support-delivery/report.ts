export type DeliveryEvent={status:string;at:string}
export type DeliveryReport={sent_at:string;events:DeliveryEvent[]}
type Ticket={customer_email:string;ticket_number:number;created_at:string}
type Provider=(path:string,query:URLSearchParams)=>Promise<unknown>
const record=(value:unknown):Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}
const date=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null
const accepted=new Set(['request','requests','sent','delivered','deferred','blocked','invalid','invalid_email','error','hardBounce','hard_bounce','softBounce','soft_bounce','spam'])
export async function deliveryReport(ticket:Ticket,provider:Provider):Promise<{reports:DeliveryReport[];limited:boolean}>{
 const email=ticket.customer_email.toLowerCase(),subject='Vimbre Support replied to request #'+ticket.ticket_number,created=Date.parse(ticket.created_at)
 if(!email||!Number.isSafeInteger(ticket.ticket_number)||!Number.isFinite(created))throw Error('Invalid ticket')
 // Metadata only. Never fetch /smtp/emails/{uuid}, which returns personalised content.
 const list=record(await provider('smtp/emails',new URLSearchParams({email,limit:'100',offset:'0',sort:'desc'})))
 if(!Array.isArray(list.transactionalEmails))throw Error('Invalid provider response')
 const matches=list.transactionalEmails.slice(0,100).map(record).filter(item=>typeof item.email==='string'&&item.email.toLowerCase()===email&&item.subject===subject&&typeof item.messageId==='string'&&item.messageId.length<=256&&date(item.date)!==null&&Date.parse(String(item.date))>=created)
 matches.sort((a,b)=>Date.parse(String(b.date))-Date.parse(String(a.date)))
 const reports:DeliveryReport[]=[]
 const seen=new Set<string>()
 for(const item of matches){
  const id=item.messageId as string
  if(seen.has(id))continue
  seen.add(id)
  if(reports.length===3)break
  const data=record(await provider('smtp/statistics/events',new URLSearchParams({email,messageId:id,limit:'100',offset:'0',days:'30',sort:'desc'})))
  if(!Array.isArray(data.events))throw Error('Invalid provider response')
  const events=data.events.slice(0,100).map(record).filter(event=>event.messageId===id&&typeof event.email==='string'&&event.email.toLowerCase()===email&&typeof event.event==='string'&&accepted.has(event.event)&&date(event.date)!==null&&Date.parse(String(event.date))>=created).map(event=>({status:event.event as string,at:date(event.date)!})).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
  reports.push({sent_at:date(item.date)!,events})
 }
 return {reports,limited:typeof list.count==='number'&&list.count>100||matches.length>3}
}
