export type Currency='GBP'|'USD'|'NGN'
export type ExpenseRecord={id:string;description:string;vendor:string|null;amount_minor:number;currency:Currency;incurred_on:string;due_on:string|null;status:'paid'|'unpaid';paid_on:string|null;payment_reference:string|null;gbp_minor:number|null}
export type PayrollRecord={id:string;staff_name:string;amount_minor:number;currency:Currency;pay_month:string;due_on:string;status:'paid'|'due';paid_on:string|null;payment_reference:string|null}
export type RegisterEntry={id:string;source:'Expense'|'Payroll';name:string;party:string;recorded_on:string;due_on:string|null;paid_on:string|null;status:'Paid'|'Unpaid'|'Due';amount_minor:number;currency:Currency;gbp_minor:number|null;payment_reference:string|null}
export function buildCostRegister(expenses:readonly ExpenseRecord[],payroll:readonly PayrollRecord[],rates:{usd_to_gbp:number|null;ngn_to_gbp:number|null}):RegisterEntry[]{
 const entries:RegisterEntry[]=[
 ...expenses.map(e=>({id:'expense:'+e.id,source:'Expense' as const,name:e.description,party:e.vendor||'Not recorded',recorded_on:e.incurred_on,due_on:e.due_on,paid_on:e.paid_on,status:(e.status==='paid'?'Paid':'Unpaid') as 'Paid'|'Unpaid',amount_minor:e.amount_minor,currency:e.currency,gbp_minor:e.gbp_minor,payment_reference:e.payment_reference})),
 ...payroll.map(p=>{const rate=p.currency==='USD'?rates.usd_to_gbp:p.currency==='NGN'?rates.ngn_to_gbp:1;return{id:'payroll:'+p.id,source:'Payroll' as const,name:'Salary: '+p.staff_name,party:p.staff_name,recorded_on:p.due_on,due_on:p.due_on,paid_on:p.paid_on,status:(p.status==='paid'?'Paid':'Due') as 'Paid'|'Due',amount_minor:p.amount_minor,currency:p.currency,gbp_minor:rate===null||!Number.isFinite(rate)||rate<=0?null:Math.round(p.amount_minor*rate),payment_reference:p.payment_reference}})
 ]
 return entries.sort((a,b)=>b.recorded_on.localeCompare(a.recorded_on)||a.id.localeCompare(b.id))
}
export function summarizeCostRegister(entries:readonly RegisterEntry[]){
 const missingFx=entries.filter(e=>e.gbp_minor===null).length;
 const paid=entries.filter(e=>e.status==='Paid'),pending=entries.filter(e=>e.status!=='Paid');
 return{count:entries.length,paidCount:paid.length,pendingCount:pending.length,missingFx,paidGbpMinor:paid.reduce((n,e)=>n+(e.gbp_minor??0),0),pendingGbpMinor:pending.reduce((n,e)=>n+(e.gbp_minor??0),0)}
}
function cell(value:unknown){let s=value==null?'':String(value);if(/^\s*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
export function costRegisterCsv(entries:readonly RegisterEntry[]){
 const rows=[['Source','Description','Party','Recorded on','Due on','Paid on','Status','Currency','Amount (minor units)','GBP equivalent (minor units)','Payment reference'],...entries.map(e=>[e.source,e.name,e.party,e.recorded_on,e.due_on,e.paid_on,e.status,e.currency,e.amount_minor,e.gbp_minor,e.payment_reference])];
 return rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'
}
