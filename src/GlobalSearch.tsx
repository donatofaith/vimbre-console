import {useEffect,useRef,useState} from 'react'
import type {FormEvent} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {message,request,supabase} from './api'
type Match={id:string;name:string;detail:string}
type Results={people:Match[];companies:Match[];error:string}
/* Runs on Enter only: every search is written to the staff activity log. */
export function GlobalSearch({people,companies}:{people:boolean;companies:boolean}){
 const [text,setText]=useState(''),[busy,setBusy]=useState(false),[results,setResults]=useState<Results|null>(null)
 const box=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null),run=useRef(0),location=useLocation()
 useEffect(()=>{run.current++;setResults(null);setBusy(false)},[location.pathname,location.search])
 useEffect(()=>{
  if(!results&&!busy)return
  const outside=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node)){run.current++;setResults(null);setBusy(false)}}
  document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside)
 },[results,busy])
 if(!people&&!companies)return null
 async function search(e:FormEvent){
  e.preventDefault();const query=text.trim();if(!query||busy)return
  const current=++run.current;setBusy(true);setResults(null);let error=''
  const [found,firms]=await Promise.all([
   people?request('people',query).then(r=>{if(r.ok)return r.data as {id:string;full_name:string;email:string;company:string}[];error=message(r.code);return []}):[],
   companies?Promise.resolve(supabase.rpc('console_company_workspace',{p_search:query,p_page:0})).then(({data,error:failed})=>{if(!failed&&data?.ok)return data.data as {id:string;name:string;plan_name?:string}[];error=message(data?.code??'unavailable');return []}).catch(()=>{error=message('unavailable');return []}):[],
  ])
  if(current!==run.current)return
  setBusy(false);setResults({error,people:found.slice(0,5).map(p=>({id:p.id,name:p.full_name,detail:p.company})),companies:firms.slice(0,5).map(c=>({id:c.id,name:c.name,detail:c.plan_name??''}))})
 }
 const label=people&&companies?'Search people and companies':people?'Search people':'Find a company',empty=results&&!results.people.length&&!results.companies.length
 return <div className="global-search" ref={box} onKeyDown={e=>{if(e.key==='Escape'&&(results||busy)){e.stopPropagation();run.current++;setResults(null);setBusy(false);input.current?.focus()}}}>
  <form role="search" onSubmit={e=>void search(e)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.500 4.500"/></svg><input ref={input} type="search" enterKeyHint="search" maxLength={80} aria-label={label} placeholder={label} value={text} onChange={e=>setText(e.target.value)}/></form>
  {(busy||results)&&<div className="global-results">{busy?<p role="status">Searching…</p>:results&&<>
   {results.error&&<p role="alert">{results.error}</p>}
   {results.people.length>0&&<section aria-label="Matching people"><h2>People</h2>{results.people.map(m=><Link key={m.id} to={'/people?person='+m.id}><strong>{m.name}</strong><span>{m.detail}</span></Link>)}</section>}
   {results.companies.length>0&&<section aria-label="Matching companies"><h2>Companies</h2>{results.companies.map(m=><Link key={m.id} to={'/companies?company='+m.id}><strong>{m.name}</strong><span>{m.detail}</span></Link>)}</section>}
   {empty&&!results.error&&<p role="status">Nothing matches that search.</p>}
  </>}</div>}
 </div>
}
