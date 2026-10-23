import {useCallback,useEffect,useState} from 'react'
import {supabase} from './api'
import './staff-management.css'

type Member={user_id:string;full_name:string;role:string;active:boolean;created_at:string}
const roles=[['owner','Owner'],['finance','Finance'],['support','Support'],['customer_success','Customer Success'],['growth','Growth'],['engineering','Engineering']]
const readableDate=(v:string)=>{const n=Date.parse(v);return Number.isFinite(n)?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Europe/London'}).format(n):'Not recorded'}

export function StaffManagement(){
 const [members,setMembers]=useState<Member[]>([])
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState('')
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [revision,setRevision]=useState(0)
 const load=useCallback(async()=>{setLoading(true);setError('');try{const {data,error}=await supabase.rpc('console_staff_manage',{p_action:'list'});if(error||!data?.ok){setError(data?.code==='access_denied'?'Only an active Owner can manage Console staff.':'Staff list could not be loaded. Check the Supabase migration and try again.');setMembers([])}else setMembers(Array.isArray(data.data)?data.data as Member[]:[])}catch{setError('Staff list could not be loaded.')}finally{setLoading(false)}},[])
 useEffect(()=>{void load()},[load,revision])
 async function change(member:Member,action:'change_role'|'suspend'|'restore',role?:string){const key=member.user_id+action;setBusy(key);setError('');setNotice('');try{const {data,error}=await supabase.rpc('console_staff_manage',{p_action:action,p_target_user_id:member.user_id,p_role:role??null});if(error||!data?.ok){const messages:Record<string,string>={last_owner_required:'The last active Owner cannot be demoted or suspended.',cannot_suspend_self:'You cannot suspend your own account.',cannot_change_own_owner_role:'You cannot remove your own Owner role.',access_denied:'Only an active Owner can manage staff.',mfa_required:'Complete authenticator verification and sign in again.',session_expired:'Your Console session has expired. Sign in again.',invalid_input:'That change is not valid.'};setError(messages[data?.code]??'The change could not be saved.')}else{setNotice(action==='change_role'?'Staff role updated.':action==='suspend'?'Staff access suspended.':'Staff access restored.');setRevision(n=>n+1)}}catch{setError('The change could not be saved. Try again.')}finally{setBusy('')}}
 return <section className="staff-management"><div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Staff management</h1><p>Manage access to Vimbre Console. Customer accounts are not shown here.</p></div><button className="secondary" onClick={()=>setRevision(n=>n+1)} disabled={loading||Boolean(busy)}>Refresh</button></div>
 {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="staff-notice" role="status">{notice}</p>}
 <div className="card"><div className="staff-table-heading"><h2>Console staff</h2><span>{members.length} staff {members.length===1?'member':'members'}</span></div>
 {loading?<p role="status">Loading staff…</p>:members.length===0&&!error?<p>No Console staff found.</p>:<div className="table-wrap"><table><thead><tr><th scope="col">Staff member</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Added</th><th scope="col">Actions</th></tr></thead><tbody>{members.map(m=><tr key={m.user_id}><td data-label="Staff member"><strong>{m.full_name}</strong><small className="staff-id">{m.user_id}</small></td><td data-label="Role"><label className="sr-only" htmlFor={'role-'+m.user_id}>Role for {m.full_name}</label><select id={'role-'+m.user_id} value={m.role} disabled={Boolean(busy)||!m.active} onChange={e=>void change(m,'change_role',e.target.value)}>{roles.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></td><td data-label="Status"><span className={m.active?'staff-status active':'staff-status suspended'}>{m.active?'Active':'Suspended'}</span></td><td data-label="Added">{readableDate(m.created_at)}</td><td data-label="Actions">{m.active?<button className="secondary" disabled={Boolean(busy)} onClick={()=>{if(window.confirm('Suspend Console access for '+m.full_name+'? Existing Console sessions will be revoked.'))void change(m,'suspend')}}>{busy===m.user_id+'suspend'?'Suspending…':'Suspend'}</button>:<button className="secondary" disabled={Boolean(busy)} onClick={()=>void change(m,'restore')}>{busy===m.user_id+'restore'?'Restoring…':'Restore access'}</button>}</td></tr>)}</tbody></table></div>}
 </div><div className="card staff-invite-note"><h2>Invite a new staff member</h2><p>Invitations are not enabled yet. The secure invitation flow must create the Auth invite, verify the recipient, and assign a permitted Console role before it can be used.</p></div>
 </section>
}
