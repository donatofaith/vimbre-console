export const companyStatus=(status:string)=>({suspended:'Suspended',trialing:'Trial',active:'Paying',complimentary:'Complimentary access',contract:'Contract',past_due:'Payment overdue',canceled:'Cancelled',free:'Free',setup:'Plan not selected',open:'Open'}[status]??'Not recorded')
export const ticketStatus=(status:string)=>({new:'Needs reply',open:'Needs reply',waiting_customer:'Reply sent',resolved:'Closed'}[status]??'Not recorded')
export function companySeats(used:number,limit:number|null|undefined){return limit==null?String(used):used+' of '+limit}
