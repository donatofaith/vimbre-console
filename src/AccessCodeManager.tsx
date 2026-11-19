import {useEffect,useState} from 'react'
import {supabase,message} from './api'

type AccessGrant = {id:string;plan:string;redeemed:boolean;redeemed_at:string|null;created_at:string;expires_at:string|null;lifetime:boolean;revoked:boolean;active:boolean}
type Issued = {code:string;plan:string;expires_at:string|null;lifetime?:boolean}
export function AccessCodeManager({companyId,companyName}:{companyId:string;companyName:string}){
 const [items,setItems]=useState<AccessGrant[]>([])
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [issued,setIssued]=useState<Issued|null>(null)
 const [plan,setPlan]=useState('business'),[lifetime,setLifetime]=useState(false),[days,setDays]=useState(30)
 const [loaded,setLoaded]=useState(false)
 async function request(action:'list'|'issue'|'revoke',payload:Record<string,unknown>={}){
  const {data,error}=await supabase.rpc('console_access_code_actions',{p_action:action,p_company:companyId,p_payload:payload})
  if(error||!data?.ok)throw Error(error?.message||message(data?.code||'unavailable'))
  return data.data
 }
 async function refresh(){
  setBusy(true);setError('')
  try{setItems(await request('list'));setLoaded(true)}catch(e){setError(e instanceof Error?e.message:'Could not load access grants.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{setIssued(null);setLoaded(false);setItems([]);void refresh()},[companyId])
 async function issue(event:React.FormEvent){
  event.preventDefault()
  if(!window.confirm('Issue a '+(lifetime?'lifetime':'temporary')+' '+plan+' access code for '+companyName+'? The code can only be copied now.'))return
  setIssued(null);setError('');setNotice('');setBusy(true)
  try{const grant=await request('issue',{plan,lifetime,days});setIssued(grant);setNotice('Code generated. Copy it now; it cannot be retrieved later.');setItems(await request('list'))}
  catch(e){setError(e instanceof Error?e.message:'Could not issue access code.')}
  finally{setBusy(false)}
 }
 async function revoke(item:AccessGrant){
  if(!window.confirm('Revoke this '+item.plan+' access grant for '+companyName+'? An active grant may affect the company’s access immediately.'))return
  setIssued(null);setError('');setNotice('');setBusy(true)
  try{await request('revoke',{id:item.id});setItems(await request('list'));setNotice('Access grant revoked.')}
  catch(e){setError(e instanceof Error?e.message:'Could not revoke access grant.')}
  finally{setBusy(false)}
 }
 return <section className="card" aria-label="Company access codes">
  <h2>Access codes</h2>
  <p className="muted">Owner-only grants. These codes provide plan access independently from Stripe billing. Existing plaintext codes cannot be recovered.</p>
  {error&&<p className="error" role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  <button type="button" className="secondary" disabled={busy} onClick={()=>void refresh()}>{busy?'Updating…':'Refresh grants'}</button>
  {loaded&&<div className="table-wrap"><table><thead><tr><th>Plan</th><th>Issued</th><th>Expires</th><th>Status</th><th>Action</th></tr></thead><tbody>
   {items.map(item=><tr key={item.id}>
    <td>{item.plan}</td><td>{new Date(item.created_at).toLocaleDateString()}</td>
    <td>{item.lifetime?'Lifetime':item.expires_at?new Date(item.expires_at).toLocaleDateString():'Not recorded'}</td>
    <td>{item.revoked?'Revoked':item.active?'Active':item.redeemed?'Expired':'Not redeemed'}</td>
    <td><button type="button" className="secondary" disabled={busy||item.revoked} onClick={()=>void revoke(item)}>Revoke</button></td>
   </tr>)}
  </tbody></table>{!items.length&&<p>No access codes issued.</p>}</div>}
  <form onSubmit={e=>void issue(e)}><h3>Issue access code</h3>
   <label>Access plan<select value={plan} onChange={e=>setPlan(e.target.value)}><option value="starter">Starter</option><option value="growth">Growth</option><option value="business">Business</option></select></label>
   <label><input type="checkbox" checked={lifetime} onChange={e=>setLifetime(e.target.checked)}/> Lifetime access</label>
   {!lifetime&&<label>Valid for days<input type="number" min={1} max={365} required value={days} onChange={e=>setDays(Number(e.target.value))}/></label>}
   <button className="primary" disabled={busy}>{busy?'Processing…':'Generate one-time code'}</button>
  </form>
  {issued&&<div className="card"><h3>New code — copy once</h3><p>This is the only time the plaintext code is available. Keep it in a secure password manager.</p>
    <code style={{overflowWrap:'anywhere'}}>{issued.code}</code>
    <button type="button" className="secondary" onClick={()=>{void navigator.clipboard.writeText(issued.code)}}>Copy code</button>
    <button type="button" className="secondary" onClick={()=>setIssued(null)}>Hide code</button>
  </div>}
 </section>
}
