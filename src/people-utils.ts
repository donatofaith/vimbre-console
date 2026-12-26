export type Person={id:string;full_name:string;email:string;company:string|null;company_id?:string|null;role:string;active?:boolean;last_sign_in_at:string|null}
export type Activity='all'|'active'|'quiet'|'never'
export type SortKey='full_name'|'company'|'role'|'last_sign_in_at'
export type Sort={key:SortKey;down:boolean}
export type RoleCount={role:string;count:number}
export type PeopleResult={rows:Person[];matching:number;total_people:number;roles:RoleCount[];activity:Record<Activity,number>;companies:{id:string;name:string}[]}
const labels:Record<string,string>={hr_admin:'HR Admin',manager:'Manager',employee:'Employee'}
const rank=['employee','manager','hr_admin']
/* Matches the rule inside console_people_workspace. */
export const quietDays=14
export const defaultSort:Sort={key:'last_sign_in_at',down:true}
export const roleLabel=(role:string)=>labels[role]??role
export const count=(n:number)=>new Intl.NumberFormat('en-GB').format(n)
export const plural=(n:number,one:string,many:string)=>`${count(n)} ${n===1?one:many}`
export const initials=(name:string)=>(name??'').trim().split(/\s+/).slice(0,2).map(word=>word[0]??'').join('').toUpperCase()||'?'
export function activityOf(person:Person,now:number):Exclude<Activity,'all'>{
 if(!person.last_sign_in_at)return 'never'
 return now-Date.parse(person.last_sign_in_at)<=quietDays*86_400_000?'active':'quiet'
}
export function orderRoles(roles:RoleCount[]){
 const place=(role:string)=>rank.includes(role)?rank.indexOf(role):rank.length
 return [...roles].sort((a,b)=>place(a.role)-place(b.role)||a.role.localeCompare(b.role))
}
export const nextSort=(sort:Sort,key:SortKey):Sort=>sort.key===key?{key,down:!sort.down}:{key,down:key==='last_sign_in_at'}
