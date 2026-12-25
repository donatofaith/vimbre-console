import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Link,useLocation,useNavigate} from 'react-router-dom'
import {message,supabase} from './api'
import {PersonPanel} from './PersonPanel'
import {activityOf,count,defaultSort,initials,nextSort,orderRoles,plural,quietDays,roleLabel,type Activity,type PeopleResult,type Person,type Sort,type SortKey} from './people-utils'
import {ago} from './relative-time'
import './people.css'
type View='table'|'cards'
const pageSize=25,faces=8
const savedView=():View=>localStorage.getItem('console-people-view')==='cards'?'cards':'table'
const tabs:[Activity,string][]=[['all','All'],['active','Active'],['quiet','Quiet'],['never','Never signed in']]
const columns:[SortKey,string][]=[['full_name','Name'],['company','Company'],['role','Role'],['last_sign_in_at','Last sign in']]
const lastSeen=(p:Person)=>p.last_sign_in_at?ago(p.last_sign_in_at):'Never'

/* Always describes everyone, whatever the list below is filtered to. */
function Overview({all,selected,onOpen,onShow}:{all:PeopleResult;selected:string;onOpen:(id:string)=>void;onShow:(activity:Activity)=>void}){
 const people=all.rows.slice(0,faces),rest=all.total_people-people.length,roles=orderRoles(all.roles)
 return <section className="users-overview" aria-label="Everyone on Vimbre">
  <article className="people-card"><h2>All users</h2><strong>{count(all.total_people)}</strong><p>{count(all.activity.active)} active in the last {quietDays} days</p>
   <div className="people-faces" role="group" aria-label="Most recent people">{people.map(p=><button key={p.id} data-person={p.id} data-name={p.full_name} aria-label={'Open '+p.full_name} aria-current={p.id===selected||undefined} onClick={()=>onOpen(p.id)}>{initials(p.full_name)}</button>)}{rest>0&&<span>+{count(rest)}</span>}</div>
  </article>
  <article className="role-card"><h2>By role</h2><div className="role-bar" aria-hidden="true">{roles.map(r=><span key={r.role} className={'is-'+r.role} style={{flexGrow:r.count}}/>)}</div><ul>{roles.map(r=><li key={r.role}><i className={'is-'+r.role} aria-hidden="true"/>{roleLabel(r.role)}{r.count===1?'':'s'}<strong>{count(r.count)}</strong></li>)}</ul></article>
  <div className="users-stats"><button onClick={()=>onShow('quiet')}><span>Gone quiet</span><strong>{count(all.activity.quiet)}</strong></button><button onClick={()=>onShow('never')}><span>Never signed in</span><strong>{count(all.activity.never)}</strong></button></div>
 </section>
}

export function PeoplePage({role,canMessage,canOpenCompany,onExpired}:{role:string;canMessage:boolean;canOpenCompany:boolean;onExpired:()=>void}){
 const [result,setResult]=useState<PeopleResult|null>(null),[everyone,setEveryone]=useState<PeopleResult|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[retry,setRetry]=useState(0),[view,setView]=useState<View>(savedView)
 const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[activity,setActivity]=useState<Activity>('all'),[roleFilter,setRoleFilter]=useState(''),[company,setCompany]=useState(''),[sort,setSort]=useState<Sort>(defaultSort),[page,setPage]=useState(0)
 const location=useLocation(),navigate=useNavigate(),list=useRef<HTMLDivElement>(null),opener=useRef<HTMLElement|null>(null),scroll=useRef(0)
 const param=new URLSearchParams(location.search).get('person'),selected=param&&/^[\w-]{1,64}$/.test(param)?param:''
 const filtered=Boolean(query||activity!=='all'||roleFilter||company)
 useEffect(()=>{
  let live=true;setBusy(true);setError('')
  void Promise.resolve(supabase.rpc('console_people_workspace',{p_search:query,p_activity:activity,p_role:roleFilter,p_company:company||null,p_sort:sort.key,p_desc:sort.down,p_page:page})).then(({data,error})=>{
   if(!live)return
   if(!error&&data?.ok){const found=data.data as PeopleResult;setResult(found);if(!query&&activity==='all'&&!roleFilter&&!company&&page===0&&sort.key===defaultSort.key&&sort.down)setEveryone(found)}
   else{const code=data?.code??'unavailable';if(code==='session_expired'||code==='sign_in')onExpired();setResult(null);setError(message(code))}
  }).catch(()=>{if(live){setResult(null);setError(message('unavailable'))}}).finally(()=>{if(live)setBusy(false)})
  return()=>{live=false}
 },[query,activity,roleFilter,company,sort,page,retry,onExpired])
 const choose=(next:View)=>{localStorage.setItem('console-people-view',next);setView(next)}
 const show=(next:Activity)=>{setPage(0);setActivity(next)}
 const clear=()=>{setPage(0);setSearch('');setQuery('');setActivity('all');setRoleFilter('');setCompany('')}
 const open=(id:string)=>{const from=document.activeElement;opener.current=from instanceof HTMLElement&&from.dataset.person===id?from:null;if(!selected)scroll.current=window.scrollY;navigate('/people?person='+encodeURIComponent(id),{replace:Boolean(selected)})}
 const close=useCallback(()=>navigate('/people',{replace:true}),[navigate]),previous=useRef(selected)
 useLayoutEffect(()=>{
  const id=previous.current;previous.current=selected
  if(!id||selected)return
  const back=opener.current?.isConnected?opener.current:list.current?.querySelector<HTMLElement>(`[data-person="${id}"]`)
  window.scrollTo(0,scroll.current);back?.focus({preventScroll:true})
 },[selected])
 const now=Date.now(),people=result?.rows??[],roles=orderRoles(everyone?.roles??result?.roles??[]),matching=result?.matching??0,companies=result?.companies??everyone?.companies??[]
 const name=(p:Person)=><button className="person-open" data-person={p.id} aria-current={p.id===selected||undefined} onClick={()=>open(p.id)}>{p.full_name}</button>
 const pill=(p:Person)=>{const state=activityOf(p,now);return p.active===false?<span className="person-state is-off">Inactive</span>:<span className={'person-state is-'+state}>{state==='active'?'Active':state==='quiet'?'Quiet':'Never signed in'}</span>}
 return <div className={'users-layout'+(selected?' has-person':'')}>
  <section className="users-main" aria-labelledby="page-title">
   <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Users</h1><p>{everyone?`${plural(everyone.total_people,'person','people')} in ${plural(everyone.companies.length,'company','companies')}`:'People using Vimbre'}</p></div>{canMessage&&<Link className="button-link" to="/messages">Message users</Link>}</div>
   {everyone&&everyone.total_people>0&&<Overview all={everyone} selected={selected} onOpen={open} onShow={show}/>}
   <div className="users-list" ref={list}>
    <div className="users-tabs" role="group" aria-label="Show users by activity">{tabs.map(([id,label])=><button key={id} aria-pressed={activity===id} title={id==='active'?`Signed in within ${quietDays} days`:id==='quiet'?`No sign in for ${quietDays} days`:undefined} onClick={()=>show(id)}>{label}{result&&<span>{count(result.activity[id])}</span>}</button>)}</div>
    <div className="users-tools">
     <form onSubmit={e=>{e.preventDefault();setPage(0);setQuery(search.trim())}}><label className="sr-only" htmlFor="search">Search by name or email</label><input id="search" type="search" maxLength={80} placeholder="Name or email" value={search} onChange={e=>setSearch(e.target.value)}/><button className="secondary">Search</button></form>
     <label className="sr-only" htmlFor="role-filter">Filter by role</label><select id="role-filter" value={roleFilter} onChange={e=>{setPage(0);setRoleFilter(e.target.value)}}><option value="">All roles</option>{roles.map(r=><option key={r.role} value={r.role}>{roleLabel(r.role)}</option>)}</select>
     <label className="sr-only" htmlFor="company-filter">Filter by company</label><select id="company-filter" value={company} onChange={e=>{setPage(0);setCompany(e.target.value)}}><option value="">All companies</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
     <div className="view-switch" role="group" aria-label="Layout"><button type="button" aria-pressed={view==='table'} onClick={()=>choose('table')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>Table</button><button type="button" aria-pressed={view==='cards'} onClick={()=>choose('cards')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>Cards</button></div>
    </div>
    <p className="sr-only" role="status">{busy?'Loading users':result?plural(matching,'user','users')+' found':''}</p>
    <div className="users-results" aria-busy={busy}>
    {error?<div className="users-message"><h2>{error}</h2>{error!=='You do not have access'&&error!=='This page is not available.'&&<button className="secondary" onClick={()=>setRetry(n=>n+1)}>Try again</button>}</div>:!result?<p className="users-message">Loading users…</p>:!people.length?<div className="users-message"><h2>{filtered?'No one matches these filters':page?'No more users':'No users yet'}</h2>{filtered&&<button className="secondary" onClick={clear}>Clear filters</button>}</div>
    :view==='table'?<table className="users-table"><thead><tr>{columns.map(([key,label])=><th key={key} scope="col" aria-sort={sort.key===key?(sort.down?'descending':'ascending'):undefined}><button onClick={()=>{setPage(0);setSort(nextSort(sort,key))}}>{label}<span aria-hidden="true">{sort.key===key?(sort.down?'↓':'↑'):''}</span></button></th>)}</tr></thead><tbody>{people.map(p=><tr key={p.id} className={p.id===selected?'is-selected':undefined} onClick={e=>{if(!(e.target as HTMLElement).closest('button'))open(p.id)}}><td data-label="Name"><span className="person-name"><span className="person-avatar" aria-hidden="true">{initials(p.full_name)}</span><span>{name(p)}<span className="person-email">{p.email}</span></span></span></td><td data-label="Company">{p.company??'No company'}</td><td data-label="Role">{roleLabel(p.role)}</td><td data-label="Last sign in">{lastSeen(p)}</td></tr>)}</tbody></table>
    :<ul className="users-cards">{people.map(p=><li key={p.id} className={p.id===selected?'is-selected':undefined}><span className="person-avatar" aria-hidden="true">{initials(p.full_name)}</span><div className="person-card-name">{name(p)}<span className="person-email">{p.email}</span></div>{pill(p)}<dl><div><dt>Company</dt><dd>{p.company??'No company'}</dd></div><div><dt>Role</dt><dd>{roleLabel(p.role)}</dd></div><div><dt>Last sign in</dt><dd>{lastSeen(p)}</dd></div></dl></li>)}</ul>}
    </div>
    {result&&(people.length>0||page>0)&&<nav className="pagination" aria-label="Results"><span>{people.length?`${count(page*pageSize+1)} to ${count(page*pageSize+people.length)} of ${count(matching)}`:''}</span><button className="secondary" disabled={busy||page===0} onClick={()=>setPage(n=>n-1)}>Previous</button><button className="secondary" disabled={busy||(page+1)*pageSize>=matching} onClick={()=>setPage(n=>n+1)}>Next</button></nav>}
   </div>
  </section>
  {selected&&<PersonPanel key={selected} id={selected} role={role} canOpenCompany={canOpenCompany} onClose={close}/>}
 </div>
}
