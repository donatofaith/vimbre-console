import type {CSSProperties} from 'react'
import {useEffect,useState} from 'react'
import {message,request} from './api'
import {date} from './permissions'
import {AccountDetail} from './AccountDetail'
import {initials,roleCounts,roleLabel,signInSummary,type Person} from './people-utils'
import './people.css'

type View='table'|'cards'
const savedView=():View=>localStorage.getItem('console-people-view')==='cards'?'cards':'table'

function Avatar({name}:{name:string}){return <span className="person-avatar" aria-hidden="true">{initials(name)}</span>}

function Overview({people}:{people:Person[]}){
 const summary=signInSummary(people,Date.now()),roles=roleCounts(people),companies=new Set(people.map(p=>p.company)).size,largest=Math.max(...roles.map(r=>r.count))
 return <section className="people-overview" aria-label="Summary of the people listed on this page">
  <article className="people-hero">
   <h2>People on this page</h2>
   <strong>{people.length}</strong>
   <p>From {companies} {companies===1?'company':'companies'}</p>
   <div className="people-cluster" aria-hidden="true">{people.slice(0,8).map(p=><span key={p.id}>{initials(p.full_name)}</span>)}{people.length>8&&<span className="people-more">+{people.length-8}</span>}</div>
  </article>
  <article className="card people-roles">
   <h2>By role</h2>
   <ul>{roles.map(r=><li key={r.role} style={{'--bubble':0.62+0.38*Math.sqrt(r.count/largest)} as CSSProperties}><strong>{r.count}</strong><span>{roleLabel(r.role)}</span></li>)}</ul>
  </article>
  <div className="people-side">
   <article className="card"><h2>Signed in, last 7 days</h2><strong>{summary.recent}</strong></article>
   <article className="card"><h2>Never signed in</h2><strong>{summary.never}</strong></article>
  </div>
 </section>
}

export function PeoplePage({role,onExpired}:{role:string;onExpired:()=>void}){
 const [selected,setSelected]=useState(''),[rows,setRows]=useState<Person[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(true),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[retry,setRetry]=useState(0),[view,setView]=useState<View>(savedView)
 useEffect(()=>{let live=true;setBusy(true);setError('');setRows([]);void request('people',query,page).then(r=>{if(!live)return;if(r.ok)setRows(Array.isArray(r.data)?r.data as Person[]:[]);else{if(r.code==='session_expired'||r.code==='sign_in')onExpired();setError(message(r.code))}setBusy(false)});return()=>{live=false}},[query,page,retry,onExpired])
 const choose=(next:View)=>{localStorage.setItem('console-people-view',next);setView(next)}
 if(selected)return <AccountDetail kind="person" id={selected} role={role} onClose={()=>setSelected('')}/>
 const people=rows.slice(0,25)
 return <section className="people-page" aria-labelledby="page-title">
  <div className="page-heading"><h1 id="page-title" tabIndex={-1}>People</h1><form className="search" onSubmit={e=>{e.preventDefault();setPage(0);setQuery(search.trim())}}><label className="sr-only" htmlFor="search">Search people</label><input id="search" maxLength={80} placeholder="Search people" value={search} onChange={e=>setSearch(e.target.value)}/><button className="secondary">Search</button></form></div>
  {busy?<p role="status">Loading…</p>:error?<div className="card"><h2>{error}</h2>{error!=='You do not have access'&&error!=='This page is not available.'&&<button className="secondary" onClick={()=>setRetry(n=>n+1)}>Try again</button>}</div>:people.length?<>
   <Overview people={people}/>
   <div className="people-toolbar"><h2>{query?'Search results':'All people'}</h2><div className="view-switch" role="group" aria-label="Layout"><button type="button" aria-pressed={view==='table'} onClick={()=>choose('table')}>Table</button><button type="button" aria-pressed={view==='cards'} onClick={()=>choose('cards')}>Cards</button></div></div>
   {view==='table'?<div className="card table-wrap people-table"><table><thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Company</th><th scope="col">Role</th><th scope="col">Last sign in</th></tr></thead><tbody>{people.map(p=><tr key={p.id}><td data-label="Name"><span className="person-name"><Avatar name={p.full_name}/><button className="account-open" onClick={()=>setSelected(p.id)}>{p.full_name}</button></span></td><td data-label="Email">{p.email}</td><td data-label="Company">{p.company}</td><td data-label="Role"><span className={'role-pill role-'+p.role}>{roleLabel(p.role)}</span></td><td data-label="Last sign in">{p.last_sign_in_at?date(p.last_sign_in_at):'Never'}</td></tr>)}</tbody></table></div>
   :<ul className="people-cards">{people.map(p=><li className="card" key={p.id}><div className="person-name"><Avatar name={p.full_name}/><div><button className="account-open" onClick={()=>setSelected(p.id)}>{p.full_name}</button><span className="person-email">{p.email}</span></div></div><span className={'role-pill role-'+p.role}>{roleLabel(p.role)}</span><dl><div><dt>Company</dt><dd>{p.company}</dd></div><div><dt>Last sign in</dt><dd>{p.last_sign_in_at?date(p.last_sign_in_at):'Never'}</dd></div></dl></li>)}</ul>}
   <nav className="pagination" aria-label="Results"><button className="secondary" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page+1}</span><button className="secondary" disabled={rows.length<=25} onClick={()=>setPage(n=>n+1)}>Next</button></nav>
  </>:<div className="card"><h2>{query?'No results found':'No people yet'}</h2>{query&&<button className="secondary" onClick={()=>{setSearch('');setQuery('');setPage(0)}}>Clear search</button>}</div>}
 </section>
}
