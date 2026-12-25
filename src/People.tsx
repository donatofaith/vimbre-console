import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Link,useLocation,useNavigate} from 'react-router-dom'
import {message,request,supabase} from './api'
import {PersonPanel} from './PersonPanel'
import {activityCounts,activityOf,initials,quietDays,roleCounts,roleLabel,visiblePeople,type Activity,type Person,type Sort,type SortKey} from './people-utils'
import {ago} from './relative-time'
import './people.css'
type View='table'|'cards'
type PeopleWorkspace={rows:Person[];matching:number;total_people:number;total_companies:number;roles:{role:string;count:number}[];activity:Record<Activity,number>;companies:{id:string;name:string}[]}
const savedView=():View=>localStorage.getItem('console-people-view')==='cards'?'cards':'table'
const tabs:[Activity,string][]=[['all','All'],['active','Active'],['quiet','Quiet'],['never','Never signed in']]
const columns:[SortKey,string][]=[['full_name','Name'],['company','Company'],['role','Role'],['last_sign_in_at','Last sign in']]
const lastSeen=(p:Person)=>p.last_sign_in_at?ago(p.last_sign_in_at):'Never'

export function PeoplePage({role,canMessage,canOpenCompany,onExpired}:{role:string;canMessage:boolean;canOpenCompany:boolean;onExpired:()=>void}){
 const [rows,setRows]=useState<Person[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(true),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[retry,setRetry]=useState(0),[view,setView]=useState<View>(savedView)
 const [activity,setActivity]=useState<Activity>('all'),[roleFilter,setRoleFilter]=useState(''),[company,setCompany]=useState(''),[sort,setSort]=useState<Sort|null>(null),[summary,setSummary]=useState<PeopleWorkspace|null>(null),[legacy,setLegacy]=useState(false)
 const location=useLocation(),navigate=useNavigate(),list=useRef<HTMLDivElement>(null),scroll=useRef(0)
 const param=new URLSearchParams(location.search).get('person'),selected=param&&/^[\w-]{1,64}$/.test(param)?param:''
 useEffect(()=>{let live=true;setBusy(true);setError('');setRows([]);setSummary(null);void(async()=>{
 const args={p_search:query,p_activity:activity,p_role:roleFilter,p_company:company||null,p_sort:sort?.key??'joined',p_desc:sort?.down??true,p_page:page}
 const reply=await supabase.rpc('console_people_workspace',args)
 if(!live)return
 if(!reply.error&&reply.data?.ok){const data=reply.data.data as PeopleWorkspace;setRows(Array.isArray(data.rows)?data.rows:[]);setSummary(data);setLegacy(false);setBusy(false);return}
 const missing=reply.error?.code==='PGRST202'||reply.error?.code==='42883'||reply.error?.message?.includes('console_people_workspace')
 if(missing){setLegacy(true);const fallback=await request('people',query,page);if(!live)return;if(fallback.ok)setRows(Array.isArray(fallback.data)?fallback.data as Person[]:[]);else{if(fallback.code==='session_expired'||fallback.code==='sign_in')onExpired();setError(message(fallback.code))}}
 else{const code=reply.data?.code??'unavailable';if(code==='session_expired'||code==='sign_in')onExpired();setError(message(code))}
 setBusy(false)
 })();return()=>{live=false}},[query,activity,roleFilter,company,sort,page,retry,onExpired])
 const choose=(next:View)=>{localStorage.setItem('console-people-view',next);setView(next)}
 const open=(id:string)=>{if(!selected)scroll.current=window.scrollY;navigate('/people?person='+encodeURIComponent(id),{replace:Boolean(selected)})}
 const close=useCallback(()=>navigate('/people',{replace:true}),[navigate]),previous=useRef(selected)
 useLayoutEffect(()=>{
  const id=previous.current;previous.current=selected
  if(!id||selected)return
  window.scrollTo(0,scroll.current);list.current?.querySelector<HTMLButtonElement>(`[data-person="${id}"]`)?.focus({preventScroll:true})
 },[selected])
 const now=Date.now(),people=rows.slice(0,25),counts=summary?.activity??activityCounts(people,now),roles=summary?.roles??roleCounts(people),companies=summary?.companies??[...people.reduce((map,p)=>map.set(p.company_id??p.company,{id:p.company_id??p.company,name:p.company}),new Map<string,{id:string;name:string}>()).values()].sort((a,b)=>a.name.localeCompare(b.name))
 const shown=legacy?visiblePeople(people,{activity,role:roleFilter,company,sort},now):people,hasNext=summary?(page+1)*25<summary.matching:rows.length>25
 const sortBy=(key:SortKey)=>{setPage(0);setSort(s=>s?.key===key?(s.down===(key==='last_sign_in_at')?{key,down:!s.down}:null):{key,down:key==='last_sign_in_at'})}
 const name=(p:Person)=><button className="person-open" data-person={p.id} aria-current={p.id===selected||undefined} onClick={()=>open(p.id)}>{p.full_name}</button>
 const pill=(p:Person)=>{const state=activityOf(p,now);return p.active===false?<span className="person-state is-off">Inactive</span>:<span className={'person-state is-'+state}>{state==='active'?'Active':state==='quiet'?'Quiet':'Never signed in'}</span>}
 return <div className={'users-layout'+(selected?' has-person':'')}>
  <section className="users-main" aria-labelledby="page-title">
   <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Users</h1><p>{summary?`${summary.total_people.toLocaleString()} people in ${summary.total_companies.toLocaleString()} companies`:'People using Vimbre at every company.'}</p></div>{canMessage&&<Link className="button-link" to="/messages">Message users</Link>}</div>
   {!busy&&!error&&people.length>0&&<div className="role-split"><div className="role-bar" aria-hidden="true">{roles.map(r=><span key={r.role} className={'is-'+r.role} style={{flexGrow:r.count}}/>)}</div><ul aria-label="Roles">{roles.map(r=><li key={r.role}><i className={'is-'+r.role} aria-hidden="true"/><strong>{r.count}</strong> {roleLabel(r.role)}{r.count===1?'':'s'}</li>)}</ul></div>}
   <div className="users-list" ref={list}>
    <div className="users-tabs" role="group" aria-label="Show users by activity">{tabs.map(([id,label])=><button key={id} aria-pressed={activity===id} title={id==='active'?`Signed in within ${quietDays} days`:id==='quiet'?`No sign in for ${quietDays} days`:undefined} onClick={()=>{setPage(0);setActivity(id)}}>{label}{!busy&&!error&&<span>{counts[id]}</span>}</button>)}</div>
    <div className="users-tools">
     <form onSubmit={e=>{e.preventDefault();setPage(0);setQuery(search.trim())}}><label className="sr-only" htmlFor="search">Search by name or email</label><input id="search" type="search" maxLength={80} placeholder="Name or email" value={search} onChange={e=>setSearch(e.target.value)}/><button className="secondary">Search</button></form>
     <label className="sr-only" htmlFor="role-filter">Filter by role</label><select id="role-filter" value={roleFilter} onChange={e=>{setPage(0);setRoleFilter(e.target.value)}}><option value="">All roles</option>{roles.map(r=><option key={r.role} value={r.role}>{roleLabel(r.role)}</option>)}</select>
     <label className="sr-only" htmlFor="company-filter">Filter by company</label><select id="company-filter" value={company} onChange={e=>{setPage(0);setCompany(e.target.value)}}><option value="">All companies</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
     <div className="view-switch" role="group" aria-label="Layout"><button type="button" aria-pressed={view==='table'} onClick={()=>choose('table')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>Table</button><button type="button" aria-pressed={view==='cards'} onClick={()=>choose('cards')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>Cards</button></div>
    </div>
    {busy?<p className="users-message" role="status">Loading users…</p>:error?<div className="users-message"><h2>{error}</h2>{error!=='You do not have access'&&error!=='This page is not available.'&&<button className="secondary" onClick={()=>setRetry(n=>n+1)}>Try again</button>}</div>:!people.length?<div className="users-message"><h2>{query?'No results found':page?'No more users':'No users yet'}</h2>{query&&<button className="secondary" onClick={()=>{setSearch('');setQuery('');setPage(0)}}>Clear search</button>}</div>:!shown.length?<div className="users-message"><h2>No one here matches these filters</h2><button className="secondary" onClick={()=>{setPage(0);setActivity('all');setRoleFilter('');setCompany('')}}>Clear filters</button></div>
    :view==='table'?<table className="users-table"><thead><tr>{columns.map(([key,label])=><th key={key} scope="col" aria-sort={sort?.key===key?(sort.down?'descending':'ascending'):undefined}><button onClick={()=>sortBy(key)}>{label}<span aria-hidden="true">{sort?.key===key?(sort.down?'↓':'↑'):''}</span></button></th>)}</tr></thead><tbody>{shown.map(p=><tr key={p.id} className={p.id===selected?'is-selected':undefined} onClick={e=>{if(!(e.target as HTMLElement).closest('button'))open(p.id)}}><td data-label="Name"><span className="person-name"><span className="person-avatar" aria-hidden="true">{initials(p.full_name)}</span><span>{name(p)}<span className="person-email">{p.email}</span></span></span></td><td data-label="Company">{p.company}</td><td data-label="Role">{roleLabel(p.role)}</td><td data-label="Last sign in">{lastSeen(p)}</td></tr>)}</tbody></table>
    :<ul className="users-cards">{shown.map(p=><li key={p.id} className={p.id===selected?'is-selected':undefined}><span className="person-avatar" aria-hidden="true">{initials(p.full_name)}</span><div className="person-card-name">{name(p)}<span className="person-email">{p.email}</span></div>{pill(p)}<dl><div><dt>Company</dt><dd>{p.company}</dd></div><div><dt>Role</dt><dd>{roleLabel(p.role)}</dd></div><div><dt>Last sign in</dt><dd>{lastSeen(p)}</dd></div></dl></li>)}</ul>}
    {!busy&&!error&&(people.length>0||page>0)&&<nav className="pagination" aria-label="Results"><span>{summary?`${summary.matching?Math.min(page*25+1,summary.matching):0} to ${Math.min((page+1)*25,summary.matching)} of ${summary.matching}`:people.length?`${page*25+1} to ${page*25+people.length}`:''}{legacy&&shown.length!==people.length?`, ${shown.length} shown`:''}</span><button className="secondary" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Previous</button><button className="secondary" disabled={!hasNext} onClick={()=>setPage(n=>n+1)}>Next</button></nav>}
   </div>
  </section>
  {selected&&<PersonPanel key={selected} id={selected} role={role} canOpenCompany={canOpenCompany} onClose={close}/>}
 </div>
}
