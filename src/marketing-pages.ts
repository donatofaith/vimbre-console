export const pages = [
  {path:"/",label:"Homepage"},
  {path:"/pricing",label:"Pricing"},
  {path:"/blog",label:"Blog"},
  {path:"/how-it-works",label:"How it works"},
  {path:"/integrations",label:"Integrations"},
  {path:"/for-companies",label:"For companies"},
  {path:"/for-founders",label:"For founders"},
  {path:"/for-individuals",label:"For individuals"},
  {path:"/use-cases/handover",label:"Handover"},
  {path:"/use-cases/decisions",label:"Decision records"},
  {path:"/use-cases/workday-planner",label:"Workday planner"},
  {path:"/careers",label:"Careers"}
] as const;
export function isPublicPagePath(value:string){
 return value.length>0&&value.length<=180&&value.startsWith('/')&&!value.includes('//')&&/^\/[a-z0-9_/-]*$/i.test(value)&&
 !/^\/(?:app|api|auth|login|signup|join|forgot|reset-password)(?:\/|$)/i.test(value)
}
export function pageChoices(overrides:string[]){
 const available:{path:string;label:string}[]=pages.map(p=>({...p}));
 for(const path of overrides){
  if(isPublicPagePath(path)&&!available.some(p=>p.path===path)) available.push({path,label:`Saved page: ${path}`})
 }
 return available
}
