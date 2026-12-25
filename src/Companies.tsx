import {useCallback,useEffect,useState} from 'react'
import {Link,useLocation,useNavigate} from 'react-router-dom'
import {supabase,message} from './api'
import {date} from './permissions'
import {AccountDetail} from './AccountDetail'
import {companySeats,companyStatus} from './company-utils'
import {groupCounts,groupOf,visibleCompanies,type Company,type CompanySort,type Group} from './company-list'
import {initials} from './people-utils'
import {ago} from './relative-time'
import {SidePanel,useReturnToList} from './SidePanel'
import {useView,ViewSwitch} from './ViewSwitch'
import './companies.css'
import './people.css'
const pageSize=25
const groups:[Group,string][]=[['all','All'],['paying','Paying'],['trial','On trial'],['attention','Needs attention'],['other','Free and other']]
const active=(value:string|null)=>value?ago(value):'Not yet'
function Status({company}:{company:Company}){return <span className={'company-state is-'+groupOf(company)}>{companyStatus(company.account_status)}</span>}
function Seats({company}:{company:Company}){const {seats_used:used,seat_limit:limit}=company;return <span className="seats"><span>{companySeats(used,limit)}</span>{limit?<i aria-hidden="true"><b className={used/limit>=.9?'is-full':undefined} style={{width:Math.min(100,used/limit*100)+'%'}}/></i>:null}</span>}

export function CompaniesPage({role}:{role:string}){
 const location=useLocation(),navigate=useNavigate(),[rows,setRows]=useState<Company[]|null>(null),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0)
 const [group,setGroup]=useState<Group>('all'),[plan,setPlan]=useState(''),[sort,setSort]=useState<CompanySort|null>(null),[chosen,setChosen]=useState(''),[view,setView]=useView('console-companies-view')
 const id=new URLSearchParams(location.search).get('company'),full=id&&/^[a-f0-9-]{36}$/i.test(id)?id:null
 useEffect(()=>{if(full)return;let live=true;setBusy(true);setError('');void Promise.resolve(supabase.rpc('console_company_workspace',{p_search:query,p_page:page})).then(({data,error})=>{if(!live)return;if(error||!data?.ok){setRows(null);setError(message(data?.code??'unavailable'))}else setRows(data.data as Company[])}).catch(()=>{if(live){setRows(null);setError('Companies could not be loaded. Please retry.')}}).finally(()=>{if(live)setBusy(false)});return()=>{live=false}},[query,page,revision,full])
 const companies=(rows??[]).slice(0,pageSize),company=companies.find(c=>c.id===chosen),selected=company?.id??'',{list,remember}=useReturnToList(selected)
 const close=useCallback(()=>setChosen(''),[])
 if(full)return <AccountDetail kind="company" id={full} role={role} onClose={()=>navigate('/companies')}/>
 const seesPlans=role!=='growth',more=(rows?.length??0)>pageSize,whole=page===0&&!more,counts=groupCounts(companies),plans=[...new Set(companies.map(c=>c.plan_name).filter((p):p is string=>Boolean(p)))].sort()
 const shown=visibleCompanies(companies,seesPlans?group:'all',plan,sort),filtered=group!=='all'||Boolean(plan)
 const clear=()=>{setGroup('all');setPlan('');setSearch('');setQuery('');setPage(0)}
 const open=(id:string)=>{remember(id);setChosen(id)}
 const name=(c:Company)=><button className="person-open" data-row={c.id} aria-current={c.id===selected||undefined} onClick={()=>open(c.id)}>{c.name}</button>
 const heading=(key:CompanySort['key'],label:string)=><th scope="col" aria-sort={sort?.key===key?(sort.down?'descending':'ascending'):undefined}><button onClick={()=>setSort(sort?.key===key?{key,down:!sort.down}:{key,down:key!=='name'})}>{label}<span aria-hidden="true">{sort?.key===key?(sort.down?'↓':'↑'):''}</span></button></th>
 return <div className={'users-layout'+(company?' has-person':'')}>
  <section className="users-main" aria-labelledby="page-title">
   <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Companies</h1><p>{whole&&!query&&rows?`${companies.length} ${companies.length===1?'company':'companies'} on Vimbre`:'Every company on Vimbre'}</p></div><button className="secondary" disabled={busy} onClick={()=>setRevision(n=>n+1)}>{busy?'Refreshing…':'Refresh'}</button></div>
   <div className="users-list" ref={list}>
    {seesPlans&&<div className="users-tabs" role="group" aria-label="Show companies by status">{groups.map(([key,label])=><button key={key} aria-pressed={group===key} onClick={()=>setGroup(key)}>{label}{rows&&whole&&<span>{counts[key]}</span>}</button>)}</div>}
    <div className="users-tools">
     <form onSubmit={e=>{e.preventDefault();setPage(0);setQuery(search.trim());setRevision(n=>n+1)}}><label htmlFor="company-search" className="sr-only">Search companies</label><input id="company-search" type="search" maxLength={80} placeholder="Company name" value={search} onChange={e=>setSearch(e.target.value)}/><button className="secondary">Search</button></form>
     {plans.length>1&&<><label className="sr-only" htmlFor="plan-filter">Filter by plan</label><select id="plan-filter" value={plan} onChange={e=>setPlan(e.target.value)}><option value="">All plans</option>{plans.map(p=><option key={p}>{p}</option>)}</select></>}
     {query&&<button className="secondary" onClick={clear}>Clear</button>}
     <ViewSwitch view={view} onChange={setView}/>
    </div>
    <p className="sr-only" role="status">{busy?'Loading companies':rows?`${shown.length} companies shown`:''}</p>
    <div className="users-results" aria-busy={busy}>
    {error?<div className="users-message"><h2 role="alert">{error}</h2><button className="secondary" onClick={()=>setRevision(n=>n+1)}>Retry</button></div>:!rows?<p className="users-message">Loading companies…</p>:!companies.length?<div className="users-message"><h2>{query?'No matching companies':page?'No more companies':'No companies yet'}</h2><p>{query?'Try another company name.':page?'You have reached the end of the list.':'New workspaces will appear here when they register.'}</p></div>:!shown.length?<div className="users-message"><h2>No companies match these filters</h2><button className="secondary" onClick={()=>{setGroup('all');setPlan('')}}>Clear filters</button></div>
    :view==='table'?<table className="users-table company-rows"><thead><tr>{heading('name','Company')}{seesPlans&&<th scope="col">Status</th>}{heading('seats_used',seesPlans?'Seats':'People')}{heading('last_active_at','Last active')}{heading('open_tickets','Tickets')}</tr></thead><tbody>{shown.map(c=><tr key={c.id} className={c.id===selected?'is-selected':undefined} onClick={e=>{if(!(e.target as HTMLElement).closest('button'))open(c.id)}}><td data-label="Name"><span className="person-name"><span className="person-avatar is-square" aria-hidden="true">{initials(c.name)}</span><span>{name(c)}<span className="person-email">{seesPlans?(c.plan_name??'Plan not recorded'):'Joined '+date(c.created_at)}</span></span></span></td>{seesPlans&&<td data-label="Status"><Status company={c}/></td>}<td data-label={seesPlans?'Seats':'People'}><Seats company={c}/></td><td data-label="Last active">{active(c.last_active_at)}</td><td data-label="Tickets">{c.open_tickets?<strong>{c.open_tickets} open {c.open_tickets===1?'ticket':'tickets'}</strong>:'None'}</td></tr>)}</tbody></table>
    :<ul className="users-cards">{shown.map(c=><li key={c.id} className={c.id===selected?'is-selected':undefined}><span className="person-avatar is-square" aria-hidden="true">{initials(c.name)}</span><div className="person-card-name">{name(c)}<span className="person-email">Joined {date(c.created_at)}</span></div>{seesPlans&&<Status company={c}/>}<dl>{seesPlans&&<div><dt>Plan</dt><dd>{c.plan_name??'Not recorded'}</dd></div>}<div><dt>{seesPlans?'Seats used':'People'}</dt><dd>{companySeats(c.seats_used,c.seat_limit)}</dd></div><div><dt>Last active</dt><dd>{active(c.last_active_at)}</dd></div><div><dt>Open tickets</dt><dd>{c.open_tickets}</dd></div></dl></li>)}</ul>}
    </div>
    {rows&&(companies.length>0||page>0)&&<nav className="pagination" aria-label="Company pages"><span>{companies.length?`${page*pageSize+1} to ${page*pageSize+companies.length}`:''}{filtered&&!whole?'. Filters apply to this page.':''}</span><button className="secondary" disabled={busy||page===0} onClick={()=>setPage(n=>n-1)}>Previous</button><button className="secondary" disabled={busy||!more} onClick={()=>setPage(n=>n+1)}>Next</button></nav>}
   </div>
  </section>
  {company&&<SidePanel key={company.id} title={company.name} detail={'Joined '+date(company.created_at)} badge={initials(company.name)} square onClose={close}>
   <dl>{seesPlans&&<><div><dt>Status</dt><dd><Status company={company}/></dd></div><div><dt>Plan</dt><dd>{company.plan_name??'Not recorded'}</dd></div></>}<div><dt>{seesPlans?'Seats used':'People'}</dt><dd><Seats company={company}/></dd></div><div><dt>Last active</dt><dd>{active(company.last_active_at)}</dd></div><div><dt>Open tickets</dt><dd>{company.open_tickets}</dd></div></dl>
   <section><Link className="panel-link" to={'/companies?company='+company.id}>Open full details</Link>{['owner','customer_success'].includes(role)&&<Link className="panel-link is-quiet" to={'/messages?company='+company.id} state={{companyName:company.name}}>Message this company</Link>}</section>
  </SidePanel>}
 </div>
}
