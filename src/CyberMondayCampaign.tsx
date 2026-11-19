import {useState} from 'react'
import './cyber-campaign.css'
type Draft={title:string;percent:number;plans:string[];startsAt:string;endsAt:string;timezone:string;redemptions:string;sandboxCouponId:string}
const draftKey='vimbre-cyber-monday-2026-preview-draft'
const baseline:Draft={
 title:'Cyber Monday 2026',percent:50,plans:['Starter','Growth','Business'],
 startsAt:'2026-11-30T00:00',endsAt:'2026-12-01T00:00',
 timezone:'Europe/London',redemptions:'',sandboxCouponId:''
}
function draftFromStorage():Draft{
 try{const raw=localStorage.getItem(draftKey);if(raw){const data=JSON.parse(raw) as Partial<Draft>;if(data.percent===50&&data.startsAt===baseline.startsAt&&data.endsAt===baseline.endsAt&&data.timezone==='Europe/London'&&Array.isArray(data.plans))return {...baseline,...data}}}catch{}
 return {...baseline}
}
export function CyberMondayCampaign(){
 const [draft,setDraft]=useState(draftFromStorage)
 const [notice,setNotice]=useState('')
 const [error,setError]=useState('')
 function save(){
  if(draft.plans.length===0){setError('Select at least one paid plan.');return}
  if(draft.redemptions!==''&&(!/^\d+$/.test(draft.redemptions)||Number(draft.redemptions)<1)){setError('Redemption limit must be a positive whole number, or left blank.');return}
  if(draft.sandboxCouponId&&!/^[a-zA-Z0-9_-]{6,100}$/.test(draft.sandboxCouponId)){setError('Enter a valid Stripe sandbox coupon ID, or leave it blank.');return}
  try{localStorage.setItem(draftKey,JSON.stringify(draft));setNotice('Review draft saved on this browser only. Nothing was published or changed in Stripe.');setError('')}catch{setError('Could not store the preview draft on this browser.')}
 }
 function reset(){localStorage.removeItem(draftKey);setDraft({...baseline});setNotice('Preview settings restored to the approved baseline.');setError('')}
 const plans=['Starter','Growth','Business']
 return <section className="cyber-admin" aria-labelledby="cyber-admin-title">
  <div className="cyber-admin-intro">
   <p className="cyber-admin-eyebrow">CAMPAIGN PREVIEW · NOT PUBLISHED</p>
   <h2 id="cyber-admin-title">Cyber Monday 2026</h2>
   <p>Review the one-day offer before approval. These controls store a draft on this device only; they cannot enable the live website or modify Stripe.</p>
  </div>
  <div className="cyber-admin-grid">
   <section className="card cyber-admin-card" aria-label="Offer details">
    <h3>Offer</h3>
    <label>Campaign name<input maxLength={80} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
    <label>Percentage discount<input value={draft.percent+'%'} readOnly aria-readonly="true"/></label>
    <label>Discount duration<input readOnly value="First paid month only" aria-readonly="true"/></label>
    <fieldset><legend>Eligible plans</legend>
     {plans.map(p=><label className="cyber-check" key={p}><input type="checkbox" checked={draft.plans.includes(p)} onChange={e=>setDraft({...draft,plans:e.target.checked?[...draft.plans,p]:draft.plans.filter(x=>x!==p)})}/>{p}</label>)}
    </fieldset>
    <p className="cyber-admin-hint">The Free plan, Enterprise and existing subscriptions are excluded.</p>
   </section>
   <section className="card cyber-admin-card" aria-label="Timing and testing">
    <h3>Schedule & Stripe testing</h3>
    <label>Timezone<input value={draft.timezone} readOnly/></label>
    <label>Campaign begins<input type="datetime-local" value={draft.startsAt} readOnly/></label>
    <label>Campaign ends<input type="datetime-local" value={draft.endsAt} readOnly/></label>
    <p className="cyber-admin-hint">Exactly 24 hours, from 00:00 GMT on 30 November to 00:00 GMT on 1 December.</p>
    <label>Maximum redemptions (optional)<input inputMode="numeric" placeholder="Unlimited in preview" value={draft.redemptions} onChange={e=>setDraft({...draft,redemptions:e.target.value})}/></label>
    <label>Stripe environment<input value="Sandbox · not connected" readOnly/></label>
    <label>Sandbox coupon ID (for later testing)<input value={draft.sandboxCouponId} placeholder="Not configured" spellCheck={false} onChange={e=>setDraft({...draft,sandboxCouponId:e.target.value})}/></label>
   </section>
  </div>
  <section className="card cyber-admin-review">
   <h3>Checkout requirements</h3>
   <ul>
    <li>50% discount on the first paid invoice after a qualifying trial.</li>
    <li>Existing 14-day trial stays card-free and expires without a charge if no payment method is added.</li>
    <li>Normal monthly billing resumes after the first discounted month.</li>
    <li>Automatic activation is blocked until the live coupon, billing backend and preview have been approved.</li>
   </ul>
   {error&&<p className="error" role="alert">{error}</p>}
   {notice&&<p className="cyber-admin-notice" role="status">{notice}</p>}
   <div className="cyber-admin-actions">
    <button type="button" className="primary" onClick={save}>Save review draft</button>
    <button type="button" className="secondary" onClick={reset}>Reset preview</button>
    <a target="_blank" rel="noopener noreferrer" href="https://vimbre-hefrpqtwq-donato-faiths-projects.vercel.app/cyber-monday?cyber_preview=1">Open website preview ↗</a>
   </div>
  </section>
 </section>
}
