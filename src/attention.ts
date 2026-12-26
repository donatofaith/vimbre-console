export type Flag={kind:string;name:string;detail:string;company_id?:string}
export type Ticket={id:string;ticket_number:number;subject:string;company_name:string;status:string;created_at:string;updated_at?:string;archived_at?:string|null;spam_at?:string|null}
export type Task={key:string;kind:string;label:string;tone:'bad'|'warn'|'info';name:string;detail:string;when:string|null;to:string;page:string;action:string;ticket?:Ticket}
const kinds:Record<string,{label:string;tone:Task['tone'];order:number}>={
 payment:{label:'Payment overdue',tone:'bad',order:0},ai_errors:{label:'AI failing',tone:'bad',order:1},
 ticket:{label:'Ticket waiting',tone:'warn',order:2},trial:{label:'Trial ending',tone:'warn',order:3},ai_cost:{label:'AI spending',tone:'warn',order:4},
 quiet:{label:'Gone quiet',tone:'info',order:5},seats:{label:'Seats nearly full',tone:'info',order:6},
}
/* Archived and spam tickets stay hidden until the customer writes again. */
export function ticketWaiting(t:Ticket){
 if(t.status!=='new'&&t.status!=='open'||t.spam_at)return false
 return !t.archived_at||Date.parse(t.updated_at??'')>Date.parse(t.archived_at)
}
/* One list from the reporting rules plus tickets that still need a reply, most urgent first. */
export function needsAttention(flags:Flag[],tickets:Ticket[]):Task[]{
 const waiting=tickets.filter(ticketWaiting).sort((a,b)=>a.created_at.localeCompare(b.created_at))
 const listed=new Set(tickets.map(t=>'Ticket #'+t.ticket_number))
 const tasks=waiting.map<Task>(t=>({key:'t'+t.id,kind:'ticket',label:kinds.ticket.label,tone:kinds.ticket.tone,name:t.company_name,detail:t.subject,when:t.created_at,to:'/support?ticket='+t.id,page:'support',action:'Reply',ticket:t}))
 flags.forEach((f,i)=>{
  if(f.kind==='ticket'&&listed.has(f.name))return
  const kind=kinds[f.kind]??{label:'Check',tone:'info' as const}
  const [page,to,action]=f.kind==='payment'?['billing','/billing','Open billing']:f.kind==='ticket'?['support','/support','Open support']:f.kind.startsWith('ai_')?['ai_costs','/ai_costs','Open AI costs']:['companies',f.company_id?'/companies?company='+f.company_id:'/companies','Open company']
  tasks.push({key:f.kind+i,kind:f.kind,label:kind.label,tone:kind.tone,name:f.name,detail:f.kind==='payment'?f.detail.replace(/^Payment overdue\.\s*(?=\S)/,''):f.detail,when:null,to,page,action})
 })
 return tasks.sort((a,b)=>(kinds[a.kind]?.order??9)-(kinds[b.kind]?.order??9))
}
export function chartScale(values:number[]){
 const max=Math.max(...values,1),rough=max/4,power=10**Math.floor(Math.log10(rough)),step=[1,2,2.5,5,10].map(n=>n*power).find(n=>n>=rough)!
 return {step,top:Math.ceil(max/step)*step}
}
