export type Batch={id:string;lease:string;email:string;name:string;ticket_id:string;ticket_number:number}
type Deps={configured:boolean;rpc:(args:Record<string,unknown>)=>Promise<unknown>;send:(batch:Batch)=>Promise<Response>}
export function supportMailHandler(deps:Deps){return async(req:Request)=>{
 if(req.method!=='POST')return new Response(null,{status:405})
 const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')?.[1]
 if(!token)return new Response(null,{status:401})
 if(!deps.configured)return new Response(null,{status:503})
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))].map(x=>x.toString(16).padStart(2,'0')).join('')
 try{for(let i=0;i<5;i++){
  const batch=await deps.rpc({p_action:'claim',p_hash:hash}) as Batch|null;if(!batch)break
  let accepted=false;try{accepted=(await deps.send(batch)).ok}catch{/* Ambiguous outcomes require review, not automatic resend. */}
  await deps.rpc({p_action:'finish',p_hash:hash,p_id:batch.id,p_lease:batch.lease,p_status:accepted?'accepted':'failed'})
 }return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}})}catch{return new Response(null,{status:401})}
}}
