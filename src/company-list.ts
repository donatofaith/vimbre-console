export type Company={id:string;name:string;created_at:string;plan_name?:string;account_status:string;seats_used:number;seat_limit?:number|null;last_active_at:string|null;open_tickets:number}
export type Group='all'|'paying'|'trial'|'attention'|'other'
export type CompanySort={key:'name'|'seats_used'|'last_active_at'|'open_tickets'|'created_at';down:boolean}
const groups:Record<string,Exclude<Group,'all'>>={active:'paying',contract:'paying',trialing:'trial',past_due:'attention',suspended:'attention'}
export const groupOf=(company:Company)=>groups[company.account_status]??'other'
export function groupCounts(companies:Company[]){
 const counts:Record<Group,number>={all:companies.length,paying:0,trial:0,attention:0,other:0}
 for(const company of companies)counts[groupOf(company)]++
 return counts
}
export function visibleCompanies(companies:Company[],group:Group,plan:string,sort:CompanySort|null){
 const kept=companies.filter(c=>(group==='all'||groupOf(c)===group)&&(!plan||c.plan_name===plan))
 if(!sort)return kept
 const time=(s:string|null)=>Date.parse(s??'')||0
 const compare=(a:Company,b:Company)=>sort.key==='name'?a.name.localeCompare(b.name):sort.key==='last_active_at'||sort.key==='created_at'?time(a[sort.key])-time(b[sort.key]):a[sort.key]-b[sort.key]
 return kept.sort((a,b)=>compare(a,b)*(sort.down?-1:1))
}
