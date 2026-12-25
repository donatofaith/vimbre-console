import {Analytics} from './Analytics'
import {MarketingSeo} from './MarketingSeo'
import {BlogManager,CareersInbox}from './WebsiteContent'
import {PagesManager} from './PagesManager'
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { BrowserRouter, Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/geist'
import { configured, message, request, supabase } from './api'
import type { Staff } from './api'
import { date, pages, roleNames } from './permissions'
import './style.css'
import {ConsoleBrand as Logo} from './ConsoleBrand'
import {Verify} from './Verify'
import {PasswordRequest,PasswordReset} from './PasswordRecovery'
import {CaptureChannels} from './CaptureChannels'
import {StaffManagement} from './StaffManagement'
import {StaffInvitation} from './StaffInvitation'
import {BillingPage} from './StageOnePages'
import {SupportPage} from './SupportInbox'
import {InvestorUpdate,SharedInvestor} from './InvestorUpdate'
import {MessagesPage} from './Messages'
import {Today} from './Today'
import {SystemStatus} from './SystemStatus'
import {AISettings} from './AISettings'
import {AccountDetail} from './AccountDetail'
import {CompaniesPage} from './Companies'
import {HealthReport,AICostReport} from './HealthReports'
import {MoneyReport,ForecastReport,FinanceSettings} from './FinanceReports'
import {ReportingSettings} from './ReportingSettings'
import './reporting.css'
import {PeoplePage} from './People'
import {GlobalSearch} from './GlobalSearch'
import {canOpen,lastPages,mainPages,navigationGroups,pagePath,phonePages} from './navigation'
import './workspace-navigation.css'
import './theme.css'

function Icon({kind}:{kind:string}){const paths:Record<string,string>={home:'M3 10 12 3l9 7v11H3zM9 21v-7h6v7',building:'M5 21V3h14v18M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1',people:'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21v-2a7 7 0 0 1 14 0v2M17 5a3 3 0 0 1 0 6M19 15a5 5 0 0 1 3 5',support:'M4 14v-3a8 8 0 0 1 16 0v3M4 12H2v7h4v-7H4m16 0h2v7h-4v-7h2m0 7v2h-6',billing:'M3 5h18v14H3zM3 10h18M6 15h4',messages:'M3 4h18v13H8l-5 4zM7 8h10M7 12h7',capture:'M6 3h9l4 4v14H5V3h1M14 3v5h5M8 12h8M8 16h5',system:'M3 12h4l3-7 4 14 3-7h4M3 3h18v18H3z',health:'M3 12h4l3-7 4 14 3-7h4',money:'M3 3v18h18M7 15l4-5 4 3 5-8',forecast:'M3 3v18h18M7 16l4-4 4 2 5-8',ai:'M9 3h6v3h3v12h-3v3H9v-3H6V6h3zM10 10h4v4h-4z',settings:'M4 6h16M8 3v6M4 12h16M16 9v6M4 18h16M10 15v6',website:'M3 5h18v14H3zM3 9h18',staff:'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',menu:'M4 7h16M4 12h16M4 17h16',activity:'M4 3h16v18H4zM8 8h8M8 12h8M8 16h5'};return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[kind]||paths.home}/></svg>}
function Login({refresh}:{refresh:()=>Promise<void>}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{const {error}=await supabase.auth.signInWithPassword({email,password});if(error){setError('We could not sign you in. Check your email and password.');return}await refresh()}catch{setError('We could not sign you in. Try again.')}finally{setBusy(false)}}
 return <div className="auth"><div className="auth-brand"><Logo/></div><form onSubmit={e=>void submit(e)}><p className="eyebrow">Staff access</p><h1>Sign in to Console</h1><label>Email address<input type="email" autoComplete="username" required value={email} placeholder="name@vimbre.com" onChange={e=>setEmail(e.target.value)}/></label><div className="field"><label htmlFor="password">Password</label><span className="password"><input id="password" type={visible?'text':'password'} required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>{visible?'Hide':'Show'}</button></span></div><Link className="auth-link" to="/forgot-password">Forgot password?</Link>{error&&<p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form><p className="auth-footer">© 2026 Genade Global Services Ltd</p></div>
}
type Row=Record<string,unknown>
function Page({id,onExpired,role}:{id:string;onExpired:()=>void;role:string}){
 const [selected,setSelected]=useState('')
 const [data,setData]=useState<unknown>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[retry,setRetry]=useState(0)
 useEffect(()=>{let live=true;setBusy(true);setError('');setData(null);void request(id,query,page).then(r=>{if(!live)return;if(r.ok)setData(r.data);else{if(r.code==='session_expired'||r.code==='sign_in')onExpired();setError(message(r.code))}setBusy(false)});return()=>{live=false}},[id,query,page,retry,onExpired])
 const title=pages.find(p=>p.id===id)?.label || 'Page not found'
 const rows=Array.isArray(data)?data as Row[]:[]
 const columns=id==='companies'?[['name','Company'],['people','People'],['created_at','Joined']]:id==='people'?[['full_name','Name'],['email','Email'],['company','Company'],['role','Role'],['last_sign_in_at','Last sign in']]:[['staff','Staff member'],['action','Page'],['outcome','Result'],['created_at','Date']]
 const metrics=data&&!Array.isArray(data)?data as Record<string,number>:null
 if(selected)return <AccountDetail kind={id==='companies'?'company':'person'} id={selected} role={role} onClose={()=>setSelected('')}/>
 return <section aria-labelledby="page-title"><div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>{title}</h1></div>{id!=='today'&&id!=='activity'&&<form className="search" onSubmit={e=>{e.preventDefault();setPage(0);setQuery(search.trim())}}><label className="sr-only" htmlFor="search">Search {title.toLowerCase()}</label><input id="search" maxLength={80} placeholder={id==='companies'?'Search companies':'Search people'} value={search} onChange={e=>setSearch(e.target.value)}/><button className="secondary">Search</button></form>}</div>{busy?<p role="status">Loading…</p>:error?<div className="card"><h2>{error}</h2>{error!=='You do not have access'&&error!=='This page is not available.'&&<button className="secondary" onClick={()=>setRetry(n=>n+1)}>Try again</button>}</div>:id==='today'&&metrics?<><div className="metrics"><article className="card"><h2>New companies this week</h2><strong className="metric">{metrics.new_companies??'Not connected'}</strong><p>{typeof metrics.previous_week==='number'?`${metrics.previous_week} in the previous week`:'Previous week comparison not connected'}</p></article><article className="card"><h2>Paying companies</h2><strong className="metric">Not connected</strong><p>Requires verified billing sync</p></article><article className="card"><h2>Monthly billing</h2><strong className="metric">Not connected</strong><p>Requires verified billing sync</p></article><article className="card"><h2>Trials ending in 7 days</h2><strong className="metric">Not connected</strong><p>Trial data is not yet reliable</p></article><article className="card"><h2>Tickets waiting</h2><strong className="metric">Not connected</strong><p>Ticket response targets are not configured</p></article><article className="card"><h2>Weekly active companies</h2><strong className="metric">Not connected</strong><p>Usage aggregation is not connected</p></article><article className="card"><h2>AI cost this month</h2><strong className="metric">Not connected</strong><p>Cost aggregation is not connected</p></article><article className="card"><h2>Failed payments</h2><strong className="metric">Not connected</strong><p>Requires verified billing sync</p></article></div><p className="muted">Unavailable figures are marked rather than shown as zero. Live billing, ticket and usage data must be connected before these tiles can be used for decisions.</p></>:rows.length?<><div className="card table-wrap"><table><thead><tr>{columns.map(([key,label])=><th key={key} scope="col">{label}</th>)}</tr></thead><tbody>{rows.slice(0,25).map((row,i)=><tr key={String(row.id??i)}>{columns.map(([key,label])=><td data-label={label} key={key}>{(id==='companies'&&key==='name'||id==='people'&&key==='full_name')?<button className="account-open" onClick={()=>setSelected(String(row.id))}>{String(row[key])}</button>:key.endsWith('_at')?date(row[key]):key==='role'?({hr_admin:'HR Admin',manager:'Manager',employee:'Employee'} as Record<string,string>)[String(row[key])]||String(row[key]):String(row[key]??'Not recorded')}</td>)}</tr>)}</tbody></table></div><nav className="pagination" aria-label="Results"><button className="secondary" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page+1}</span><button className="secondary" disabled={rows.length<=25} onClick={()=>setPage(n=>n+1)}>Next</button></nav></>:<div className="card"><h2>{query?'No results found':id==='activity'?'No activity yet':`No ${title.toLowerCase()} yet`}</h2>{query&&<button className="secondary" onClick={()=>{setSearch('');setQuery('');setPage(0)}}>Clear search</button>}</div>}</section>
}
function App(){
 const [staff,setStaff]=useState<Staff|null>(null),[gate,setGate]=useState('loading'),[collapsed,setCollapsed]=useState(()=>localStorage.getItem('console-sidebar')==='collapsed'),[menu,setMenu]=useState(false)
 const navigate=useNavigate(),location=useLocation(),refreshing=useRef(false)
 const sidebarRef=useRef<HTMLElement>(null),menuButtonRef=useRef<HTMLButtonElement>(null)
 useEffect(()=>{
  if(!menu)return;
  const sidebar=sidebarRef.current;if(!sidebar)return;
  const previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  sidebar.querySelector<HTMLButtonElement>('.menu-close')?.focus();
  const keys=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();setMenu(false);return}
   if(event.key!=='Tab')return;
   const items=Array.from(sidebar.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),[tabindex="0"]')).filter(el=>el.getClientRects().length);
   const first=items[0],last=items.at(-1);if(!first||!last)return;
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
  };
  const desktop=window.matchMedia('(min-width:1025px)'),resize=()=>{if(desktop.matches)setMenu(false)};
  document.addEventListener('keydown',keys);desktop.addEventListener('change',resize);
  return()=>{document.body.style.overflow=previousOverflow;document.removeEventListener('keydown',keys);desktop.removeEventListener('change',resize);menuButtonRef.current?.focus()};
 },[menu])
 const recoveryRoute=location.pathname==='/forgot-password'||location.pathname==='/reset-password'||location.pathname==='/accept-invitation'
 const signOut=useCallback(()=>{setStaff(null);setGate('sign_in');void supabase.auth.signOut({scope:'local'});navigate('/',{replace:true})},[navigate])
 const refresh=useCallback(async()=>{if(refreshing.current)return;refreshing.current=true;try{const {data}=await supabase.auth.getSession();if(!data.session){setStaff(null);setGate('sign_in');return}const aal=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();if(!aal.error&&aal.data.currentLevel!=='aal2'&&aal.data.nextLevel==='aal2'){setStaff(null);setGate('mfa_required');return}const r=await request('self');if(r.ok){setStaff(r.data as Staff);setGate('ready')}else{setStaff(null);setGate(r.code);if(r.code==='session_expired'||r.code==='sign_in')void supabase.auth.signOut({scope:'local'})}}finally{refreshing.current=false}},[])
 useEffect(()=>{if(!configured){setGate('configuration');return}if(!recoveryRoute)void refresh();const {data}=supabase.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){setStaff(null);setGate('sign_in')}});return()=>data.subscription.unsubscribe()},[refresh,recoveryRoute])
 useEffect(()=>{setMenu(false);window.scrollTo(0,0);document.title=`${pages.find(p=>'/'+p.id===location.pathname)?.label||'Today'} | Vimbre Console`;document.getElementById('page-title')?.focus({preventScroll:true})},[location.pathname])
 useEffect(()=>{if(gate!=='ready')return;let last=Date.now(),lastTouch=Date.now();const activity=()=>{last=Date.now();if(last-lastTouch>240000){lastTouch=last;void request('touch').then(r=>{if(!r.ok&&(r.code==='session_expired'||r.code==='access_denied'))signOut()})}};const timer=window.setInterval(()=>{if(Date.now()-last>=7200000)signOut()},15000);for(const name of ['pointerdown','keydown','input'])window.addEventListener(name,activity,{passive:true});return()=>{window.clearInterval(timer);for(const name of ['pointerdown','keydown','input'])window.removeEventListener(name,activity)}},[gate,signOut])
 if(configured&&location.pathname==='/accept-invitation')return <StaffInvitation/>
 if(configured&&location.pathname==='/forgot-password')return <PasswordRequest/>
 if(configured&&location.pathname==='/reset-password')return <PasswordReset/>
 if(gate==='loading')return <div className="auth"><Logo/><p role="status">Loading…</p></div>
 if(gate==='sign_in'||gate==='sign_in_required'||gate==='session_expired')return <Login refresh={refresh}/>
 if(gate==='mfa_required')return <Verify refresh={refresh} signOut={signOut}/>
 if(gate!=='ready'||!staff)return <div className="auth"><Logo/><div className="card"><h1>{gate==='access_denied'?'You do not have access':'Console is unavailable'}</h1>{gate!=='access_denied'&&<p>Contact your administrator.</p>}<button className="secondary" onClick={signOut}>Sign out</button></div></div>
 const id=location.pathname==='/'?'today':location.pathname.slice(1)
 const allowed=(page:string)=>canOpen(page,staff)
 const link=(pageId:string)=>{const p=pages.find(page=>page.id===pageId);return p&&allowed(p.id)&&<NavLink key={p.id} to={pagePath(p.id)} end title={p.label}><Icon kind={p.id==='team'?'staff':p.icon}/><span>{p.id==='settings'&&staff.role==='finance'?'Finance inputs':p.label}</span></NavLink>}
 const personInitials=staff.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()
 return <div className={`layout${collapsed?' collapsed':''}${menu?' menu-open':''}`}><a className="skip" href="#main">Skip to content</a><aside ref={sidebarRef} id="console-navigation" className="sidebar" aria-label="Console navigation" role={menu?'dialog':undefined} aria-modal={menu||undefined}><button className="menu-close" aria-label="Close menu" onClick={()=>setMenu(false)}>×</button><Logo/><p className="sidebar-context">Console</p><nav aria-label="Console pages"><div className="console-nav-main">{mainPages.map(link)}</div><div className="console-nav-more">{navigationGroups.map(group=>{
 const ids=group.ids.filter(allowed);if(!ids.length)return null
 return <details key={group.label+String(ids.includes(id))} className="console-nav-group" open={ids.includes(id)}><summary><Icon kind={group.icon}/><span>{group.label}</span><span className="console-nav-chevron" aria-hidden="true"/></summary><div className="console-nav-links">{ids.map(link)}</div></details>
})}{lastPages.map(link)}</div></nav><div className="sidebar-bottom"><button className="console-signout" onClick={signOut}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v16h5M13 8l4 4-4 4M8 12h12"/></svg><span>Sign out</span></button><div className="staff"><span className="staff-avatar" aria-hidden="true">{personInitials}</span><div><strong>{staff.name}</strong><span>{roleNames[staff.role]}</span></div></div></div></aside>{menu&&<button className="scrim" aria-label="Close menu" onClick={()=>setMenu(false)}/>}<div className="body" inert={menu}><header><button className="sidebar-toggle" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} aria-expanded={!collapsed} aria-controls="console-navigation" title={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={()=>{localStorage.setItem('console-sidebar',collapsed?'expanded':'collapsed');setCollapsed(!collapsed)}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v16H3z M9 4v16 M14 9l-3 3 3 3"/></svg></button><img className="header-mark" src="/vimbre-mark-colour.svg" alt="" width="28" height="28"/><GlobalSearch people={allowed('people')} companies={allowed('companies')}/><div className="header-person"><span className="staff-avatar" aria-hidden="true">{personInitials}</span><span>{staff.name}<small>{roleNames[staff.role]}</small></span></div></header><main id="main">{id==='analytics'?(['owner','growth'].includes(staff.role)?<Analytics onExpired={signOut}/>:<div className="card"><h1>You do not have access</h1></div>):id==='marketing'?<MarketingSeo role={staff.role}/>:id==='pages'?<PagesManager/>:id==='blog'?<BlogManager/>:id==='careers'?<CareersInbox/>:id==='companies'?<CompaniesPage role={staff.role}/>:id==='people'?<PeoplePage role={staff.role} canMessage={allowed('messages')} canOpenCompany={allowed('companies')} onExpired={signOut}/>:id==='investor'?<InvestorUpdate role={staff.role}/>:id==='health'?<HealthReport/>:id==='ai_costs'?<AICostReport/>:id==='money'?<MoneyReport/>:id==='forecast'?<ForecastReport/>:id==='settings'?(staff.role==='finance'?<FinanceSettings/>:<ReportingSettings/>):id==='today'?<Today key={staff.role} role={staff.role} permissions={staff.permissions}/>:id==='system'?<SystemStatus key={staff.role}/>:id==='ai_settings'?<AISettings key={staff.role}/>:id==='capture'?<CaptureChannels onExpired={signOut}/>:id==='team'?<StaffManagement/>:id==='support'?<SupportPage role={staff.role}/>:id==='messages'?<MessagesPage role={staff.role}/>:id==='billing'?<BillingPage role={staff.role}/>:<Page key={id} id={id} role={staff.role} onExpired={signOut}/ >}</main><nav className="phone-bar" aria-label="Quick pages">{phonePages.map(link)}<button ref={menuButtonRef} aria-controls="console-navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}><Icon kind="menu"/><span>Menu</span></button></nav></div></div>
}
const root=document.getElementById('root');if(root)createRoot(root).render(<BrowserRouter>{window.location.pathname==='/investor-share'?<SharedInvestor/>:<App/>}</BrowserRouter>)



