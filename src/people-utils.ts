export type Person={id:string;full_name:string;email:string;company:string;role:string;last_sign_in_at:string|null}
const labels:Record<string,string>={hr_admin:'HR Admin',manager:'Manager',employee:'Employee'}
const week=7*24*60*60*1000
export const roleLabel=(role:string)=>labels[role]??role
export const initials=(name:string)=>(name??'').trim().split(/\s+/).slice(0,2).map(word=>word[0]??'').join('').toUpperCase()||'?'
export function roleCounts(people:Person[]){
 const counts=new Map<string,number>()
 for(const {role} of people)counts.set(role,(counts.get(role)??0)+1)
 return [...counts].map(([role,count])=>({role,count})).sort((a,b)=>b.count-a.count)
}
export function signInSummary(people:Person[],now:number){
 return {
  recent:people.filter(p=>p.last_sign_in_at&&now-Date.parse(p.last_sign_in_at)<=week).length,
  never:people.filter(p=>!p.last_sign_in_at).length,
 }
}
