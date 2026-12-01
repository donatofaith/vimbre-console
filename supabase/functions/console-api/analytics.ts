// Server-only GA4 aggregate reports. Never return upstream bodies, tokens or credentials.
const DAY=86400000
export type Range={startDate:string;endDate:string}
export const analyticsRole=(role:unknown)=>role==='owner'||role==='growth'
const iso=(n:number)=>new Date(n).toISOString().slice(0,10)
export function dateRanges(input:string,now=Date.now()){
 const parts=input.split(':')
 if(parts.length!==2||parts.some(s=>!/^\d{4}-\d{2}-\d{2}$/.test(s)))return null
 const [a,b]=parts.map(s=>Date.parse(s+'T00:00:00Z'))
 if(!Number.isFinite(a)||!Number.isFinite(b)||iso(a)!==parts[0]||iso(b)!==parts[1]||a>b||b-a>=90*DAY||b> Date.parse(iso(now)+'T00:00:00Z')||a<Date.UTC(2020,0,1))return null
 const span=b-a+DAY
 return {current:{startDate:iso(a),endDate:iso(b)},previous:{startDate:iso(a-span),endDate:iso(a-DAY)}}
}
const PUBLIC='^(/|/(about|cyber-monday|pricing|faq|how-it-works|integrations|tour|careers|privacy|terms|competition-terms|meeting-minutes-template|project-handover-template|for-individuals|for-founders|for-companies|use-cases/(handover|decisions|workday-planner)|blog(/[a-z0-9]+(-[a-z0-9]+)*)?)/?)$'
const BLOG='^/blog(/[a-z0-9]+(-[a-z0-9]+)*)?/?$'
const filter=(fieldName:string,value:string,matchType='FULL_REGEXP')=>({filter:{fieldName,stringFilter:{value,matchType,caseSensitive:true}}})
const site=filter('hostName','^(www\\.)?vimbre\\.com$')
const scope=(path=PUBLIC,event?:string)=>({andGroup:{expressions:[site,filter('pagePath',path),...(event?[filter('eventName',event,'EXACT')]:[])]}})
const STATIC=['/','/about','/pricing','/faq','/how-it-works','/integrations','/tour','/careers','/privacy','/terms','/competition-terms','/cyber-monday','/for-individuals','/for-founders','/for-companies','/use-cases/handover','/use-cases/decisions','/use-cases/workday-planner','/blog']
const reserved=new Set(['app','api','auth','login','signup','join','forgot','reset-password','verify-email','role-guide','handover-share','other','admin','assets','robots','sitemap','llms','favicon','index'])
export function publishedPaths(pages:unknown,posts:unknown){
 if(!Array.isArray(pages)||!Array.isArray(posts))throw Error('ga4_catalog_unavailable')
 const slug=(row:unknown)=>{const value=(row as {slug?:unknown}|null)?.slug;return typeof value==='string'&&value.length<=100&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)?value:null}
 const paths=new Set(STATIC),blog=new Set(['/blog'])
 for(const row of pages){const value=slug(row);if(value&&!reserved.has(value))paths.add('/'+value)}
 for(const row of posts){const value=slug(row);if(value){blog.add('/blog/'+value);paths.add('/blog/'+value)}}
 // Never truncate the catalog silently or broaden the scope on failure.
 if(paths.size>1000)throw Error('ga4_catalog_unavailable')
 return {paths,blog}
}
type Catalog=ReturnType<typeof publishedPaths>
const exactPaths=(paths:Set<string>)=>({filter:{fieldName:'pagePath',inListFilter:{values:[...paths].flatMap(p=>p==='/'?[p]:[p,p+'/']),caseSensitive:true}}})
const exactScope=(paths:Set<string>)=>({andGroup:{expressions:[site,exactPaths(paths)]}})
const summaryMetrics=['activeUsers','newUsers','sessions','screenPageViews','userEngagementDuration','eventCount','keyEvents','engagedSessions']
const channels=new Set(['Direct','Organic Search','Paid Search','Organic Social','Paid Social','Referral','Email','Display','Affiliates','Organic Video','Paid Video','Organic Shopping','Paid Shopping','Cross-network','Paid Other','SMS','Mobile Push Notifications','Audio','Unassigned','AI Assistants','(not set)'])
export function projectChannels(r:Report){return rows(r).flatMap(row=>{const labelValue=label(row),value=number(row,0);return value!==null&&channels.has(labelValue)?[{label:labelValue,value}]:[]})}

type Row={dimensionValues?:{value?:string}[];metricValues?:{value?:string}[]}
type Report={rows?:Row[];metadata?:{subjectToThresholding?:boolean;dataLossFromOtherRow?:boolean;samplingMetadatas?:unknown[]}}
// GA4 may omit headers and rows entirely on successful empty reports.
export function normalizeReport(data:unknown):Report{
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('ga4_unavailable')
 const report=data as Report&{kind?:string;metricHeaders?:unknown;rowCount?:number}
 if(Array.isArray(report.metricHeaders))return report
 if((report.kind==='analyticsData#runReport'||report.kind==='analyticsData#runRealtimeReport')&&(report.metadata||report.kind==='analyticsData#runRealtimeReport')&&(!report.rows||Array.isArray(report.rows)&&report.rows.length===0)&&(!report.rowCount||report.rowCount===0))return {...report,rows:[]}
 throw Error('ga4_unavailable')
}
type Credentials={property:string;email:string;key:string}
type Env=(name:string)=>string|undefined
export function credentials(env:Env):Credentials|null{
 const property=env('GA4_PROPERTY_ID'),email=env('GA4_CLIENT_EMAIL'),key=env('GA4_PRIVATE_KEY')
 if(!property||!email||!key)return null
 if(!/^\d{1,20}$/.test(property)||!/^[-a-z0-9_.]+@[-a-z0-9.]+\.iam\.gserviceaccount\.com$/i.test(email))throw Error('ga4_invalid_credentials')
 return {property,email,key:key.replace(/\\n/g,'\n')}
}
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_')
const encode=(value:unknown)=>b64(new TextEncoder().encode(JSON.stringify(value)))
async function accessToken(c:Credentials){
 let assertion:string
 try{
  const pem=c.key.trim().replace(/^-----BEGIN PRIVATE KEY-----\s*/,'').replace(/\s*-----END PRIVATE KEY-----$/,'').replace(/\s/g,'')
  const raw=Uint8Array.from(atob(pem),ch=>ch.charCodeAt(0))
  const key=await crypto.subtle.importKey('pkcs8',raw,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign'])
  const iat=Math.floor(Date.now()/1000)
  const unsigned=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:c.email,scope:'https://www.googleapis.com/auth/analytics.readonly',aud:'https://oauth2.googleapis.com/token',iat,exp:iat+3600})
  assertion=unsigned+'.'+b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(unsigned))))
 }catch{throw Error('ga4_invalid_credentials')}
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(10000),redirect:'error'})
 if(!response.ok){console.warn('GA4 token exchange failed',response.status);throw Error(response.status===400||response.status===401||response.status===403?'ga4_invalid_credentials':'ga4_unavailable')}
 const result=await response.json()
 if(typeof result.access_token!=='string'||!result.access_token)throw Error('ga4_unavailable')
 return result.access_token as string
}
const number=(row:Row|undefined,i:number)=>{const v=row?.metricValues?.[i]?.value;return typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null}
const label=(row:Row,i=0)=>row.dimensionValues?.[i]?.value??''
const safeGeo=(s:string)=>s.length<=100&&/^[\p{L}\p{M} .,'’()-]+$/u.test(s)
const rows=(r:Report)=>Array.isArray(r.rows)?r.rows:[]
function summary(r:Report,returning:Report){
 const row=rows(r)[0],visitors=number(row,0),engagement=number(row,4),ret=rows(returning).find(x=>label(x)==='returning')
 return {visitors,newVisitors:number(row,1),returningVisitors:ret?number(ret,0):null,sessions:number(row,2),pageViews:number(row,3),engagementSeconds:visitors&&engagement!==null?engagement/visitors:null,eventCount:number(row,5),keyEvents:number(row,6),engagedSessions:number(row,7)}
}
export function projectReport(r:Report,kind:'country'|'city'|'device'|'pages'|'blog'|'trend'|'clicks',allowed?:Set<string>){
 return rows(r).flatMap(row=>{
  const key=label(row),value=number(row,0)
  if(value===null)return []
  if(kind==='trend')return /^\d{8}$/.test(key)?[{label:key,value}]:[]
  if(kind==='country'||kind==='city'){
   if(!safeGeo(key)||value<5)return []
   if(kind==='city'){const city=label(row,1);return safeGeo(city)?[{label:city+', '+key,value}]:[]}
   return [{label:key,value}]
  }
  if(kind==='device')return ['desktop','mobile','tablet','smart tv'].includes(key)?[{label:key,value}]:[]
  if(allowed?!allowed.has(key.replace(/\/$/,'')||'/'):!(new RegExp(kind==='pages'?PUBLIC:BLOG)).test(key))return []
  if(kind==='clicks')return ['blog_link_click','blog_cta_click'].includes(label(row,1))?[{label:key,value,event:label(row,1)}]:[]
  return [{label:key,value,visitors:number(row,1)}]
 })
}
// Bound simultaneous upstream requests across the two allowed in-flight report loads.
export async function runInGroups<T>(jobs:(()=>Promise<T>)[],size=4):Promise<T[]>{
 const results:T[]=[]
 for(let offset=0;offset<jobs.length;offset+=size){
  const group=await Promise.allSettled(jobs.slice(offset,offset+size).map(job=>job()))
  for(const item of group){if(item.status==='rejected')throw item.reason;results.push(item.value)}
 }
 return results
}
async function load(c:Credentials,ranges:NonNullable<ReturnType<typeof dateRanges>>,catalog:Catalog){
 const token=await accessToken(c)
 const run=async(range:Range,metrics:string[],dimensions:string[]=[],dimensionFilter:unknown=exactScope(catalog.paths),limit=100):Promise<Report>=>{
  const response=await fetch('https://analyticsdata.googleapis.com/v1beta/properties/'+c.property+':runReport',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({dateRanges:[range],metrics:metrics.map(name=>({name})),dimensions:dimensions.map(name=>({name})),dimensionFilter,limit, ...(dimensions.length?{orderBys:[dimensions[0]==='date'?{dimension:{dimensionName:'date'}}:{metric:{metricName:metrics[0]},desc:true}]}:{})}),signal:AbortSignal.timeout(12000),redirect:'error'})
  if(!response.ok){console.warn('GA4 report failed',response.status,dimensions.join(','));throw Error(response.status===401||response.status===403?'ga4_access_denied':response.status===429?'ga4_quota':'ga4_unavailable')}
  const data=await response.json()
  return normalizeReport(data)
 }
 const cur=ranges.current,prev=ranges.previous
 const clickFilter={andGroup:{expressions:[site,exactPaths(catalog.blog),{filter:{fieldName:'eventName',inListFilter:{values:['blog_link_click','blog_cta_click'],caseSensitive:true}}}]}}
 const reports=await runInGroups([
  ()=>run(cur,summaryMetrics),()=>run(prev,summaryMetrics),
  ()=>run(cur,['activeUsers'],['newVsReturning']),()=>run(prev,['activeUsers'],['newVsReturning']),
  ()=>run(cur,['activeUsers'],['date']),()=>run(cur,['activeUsers'],['country'],exactScope(catalog.paths),20),
  ()=>run(cur,['activeUsers'],['country','city'],exactScope(catalog.paths),30),()=>run(cur,['activeUsers'],['deviceCategory'],exactScope(catalog.paths),10),
  ()=>run(cur,['screenPageViews','activeUsers'],['pagePath'],exactScope(catalog.paths),30),
  ()=>run(cur,['screenPageViews','activeUsers'],['pagePath'],exactScope(catalog.blog),100),
  ()=>run(cur,['eventCount'],['pagePath','eventName'],clickFilter,200),
  ()=>run(cur,['sessions'],['sessionDefaultChannelGroup'],exactScope(catalog.paths),30)
 ])
 const [current,previous,returning,oldReturning,trend,country,city,device,pages,blog,clicks,traffic]=reports
 return {ranges,current:summary(current,returning),previous:summary(previous,oldReturning),trend:projectReport(trend,'trend'),countries:projectReport(country,'country'),cities:projectReport(city,'city'),devices:projectReport(device,'device'),pages:projectReport(pages,'pages',catalog.paths),blog:projectReport(blog,'blog',catalog.blog),clicks:projectReport(clicks,'clicks',catalog.blog),traffic:projectChannels(traffic),limited:reports.some(r=>r.metadata?.subjectToThresholding||r.metadata?.dataLossFromOtherRow||r.metadata?.samplingMetadatas?.length),generatedAt:new Date().toISOString()}
}
const cache=new Map<string,{expires:number;result:Awaited<ReturnType<typeof load>>}>()
const pending=new Map<string,Promise<Awaited<ReturnType<typeof load>>>>()
export async function analyticsReport(search:string,env:Env,catalog?:Catalog){
 const ranges=dateRanges(search)
 if(!ranges)return {status:400,body:{ok:false,code:'analytics_invalid_dates'}}
 try{
  const c=credentials(env)
  if(!c){console.warn('GA4 configuration missing');return {status:503,body:{ok:false,code:'ga4_not_configured'}}}
  if(!catalog){return {status:503,body:{ok:false,code:'ga4_catalog_unavailable'}}}
  const key=c.property+':'+search+':'+JSON.stringify([...catalog.paths].sort())
  const hit=cache.get(key)
  if(hit&&hit.expires>Date.now())return {status:200,body:{ok:true,data:hit.result}}
  let job=pending.get(key)
  if(!job){
   if(pending.size>=2)return {status:429,body:{ok:false,code:'ga4_quota'}}
   job=load(c,ranges,catalog).then(result=>{if(cache.size>=32)cache.delete(cache.keys().next().value!);cache.set(key,{expires:Date.now()+300000,result});return result}).finally(()=>pending.delete(key))
   pending.set(key,job)
  }
  return {status:200,body:{ok:true,data:await job}}
 }catch(error){
  const code=error instanceof Error&&['ga4_invalid_credentials','ga4_access_denied','ga4_quota'].includes(error.message)?error.message:'ga4_unavailable'
  console.warn('GA4 request failed',code)
  return {status:code==='ga4_quota'?429:503,body:{ok:false,code}}
 }
}

const realtimeCache=new Map<string,{expires:number;value:number|null}>()
const realtimePending=new Map<string,Promise<number|null>>()
export async function realtimeReport(env:Env){
 try{
  const c=credentials(env)
  if(!c)return {status:503,body:{ok:false,code:'ga4_not_configured'}}
  const cached=realtimeCache.get(c.property)
  if(cached&&cached.expires>Date.now())return {status:200,body:{ok:true,data:{visitors:cached.value}}}
  let job=realtimePending.get(c.property)
  if(!job){job=(async()=>{
   const token=await accessToken(c)
   const response=await fetch('https://analyticsdata.googleapis.com/v1beta/properties/'+c.property+':runRealtimeReport',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({metrics:[{name:'activeUsers'}],dimensionFilter:filter('eventName','vimbre_public_visit','EXACT'),minuteRanges:[{startMinutesAgo:29,endMinutesAgo:0}]}),signal:AbortSignal.timeout(12000),redirect:'error'})
   if(!response.ok)throw Error('ga4_unavailable')
   const report=normalizeReport(await response.json()),value=number(rows(report)[0],0)
   // Empty/thresholded reports are not evidence of zero active visitors.
   realtimeCache.set(c.property,{expires:Date.now()+30000,value})
   return value
  })().finally(()=>realtimePending.delete(c.property));realtimePending.set(c.property,job)}
  return {status:200,body:{ok:true,data:{visitors:await job}}}
 }catch{return {status:503,body:{ok:false,code:'ga4_unavailable'}}}
}
