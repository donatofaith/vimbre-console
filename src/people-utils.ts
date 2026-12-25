export type Person={id:string;full_name:string;email:string;company:string;company_id?:string;role:string;active?:boolean;last_sign_in_at:string|null}
export type Activity='all'|'active'|'quiet'|'never'
export type SortKey='full_name'|'company'|'role'|'last_sign_in_at'
export type Sort={key:SortKey;down:boolean}
const labels:Record<string,string>={hr_admin:'HR Admin',manager:'Manager',employee:'Employee'}
const rank=['employee','manager','hr_admin']
export const quietDays=14
export const roleLabel=(role:string)=>labels[role]??role
export const initials=(name:string)=>(name??'').trim().split(/\s+/).slice(0,2).map(word=>word[0]??'').join('').toUpperCase()||'?'
export function activityOf(person:Person,now:number):Exclude<Activity,'all'>{
 if(!person.last_sign_in_at)return 'never'
 return now-Date.parse(person.last_sign_in_at)<=quietDays*86_400_000?'active':'quiet'
}
export function activityCounts(people:Person[],now:number){
 const counts={all:people.length,active:0,quiet:0,never:0}
 for(const person of people)counts[activityOf(person,now)]++
 return counts
}
export function roleCounts(people:Person[]){
 const counts=new Map<string,number>()
 for(const {role} of people)counts.set(role,(counts.get(role)??0)+1)
 const place=(role:string)=>rank.includes(role)?rank.indexOf(role):rank.length
 return [...counts].map(([role,count])=>({role,count})).sort((a,b)=>place(a.role)-place(b.role)||a.role.localeCompare(b.role))
}
export function visiblePeople(people:Person[],{activity,role,company,sort}:{activity:Activity;role:string;company:string;sort:Sort|null},now:number){
 const kept=people.filter(p=>(activity==='all'||activityOf(p,now)===activity)&&(!role||p.role===role)&&(!company||p.company===company))
 if(!sort)return kept
 const value=(p:Person)=>sort.key==='last_sign_in_at'?String(Date.parse(p.last_sign_in_at??'')||0).padStart(15,'0'):sort.key==='role'?roleLabel(p.role):p[sort.key]??''
 return kept.sort((a,b)=>value(a).localeCompare(value(b))*(sort.down?-1:1))
}
