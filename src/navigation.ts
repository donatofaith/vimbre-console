export type NavGroup={label:string;icon:string;ids:string[]}
/* Daily pages stay one tap away. Less frequent pages sit inside a group. */
export const mainPages=['today','people','companies','support','messages']
export const navigationGroups:NavGroup[]=[
 {label:'Finance',icon:'money',ids:['billing','money','forecast','health','investor','ai_costs']},
 {label:'Website',icon:'website',ids:['pages','blog','marketing','analytics','careers']},
 {label:'Operations',icon:'settings',ids:['ai_settings','settings','capture','system','activity']},
]
export const lastPages=['team']
export const phonePages=['today','people','support','money']
type Viewer={role:string;permissions:Record<string,string>}
export function canOpen(id:string,{role,permissions}:Viewer){
 if(id==='analytics')return ['owner','growth'].includes(role)
 if(id==='marketing'||id==='pages')return role==='owner'
 if(id==='messages'&&role==='support')return false
 return Boolean(permissions[id])
}
export const pagePath=(id:string)=>id==='today'?'/':'/'+id
