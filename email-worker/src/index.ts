import PostalMime from 'postal-mime'
type Env={VIMBRE_SUPPORT_INBOUND_SECRET:string;INBOUND_DOMAIN:string}
type Incoming={from:string;to:string;raw:ReadableStream<Uint8Array>;rawSize:number;headers:Headers;setReject:(reason:string)=>void}
export default{async email(message:Incoming,env:Env){
 if(!/^[a-f0-9]{64}$/.test(env.VIMBRE_SUPPORT_INBOUND_SECRET)||!env.INBOUND_DOMAIN){message.setReject('Support email is not configured.');return}
 if(message.rawSize>262144){message.setReject('Use a message smaller than 256 KB without attachments.');return}
 const chunks:Uint8Array[]=[];let size=0;const reader=message.raw.getReader();while(true){const{done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();message.setReject('Message too large.');return}chunks.push(value)}const raw=new Uint8Array(size);let offset=0;for(const c of chunks){raw.set(c,offset);offset+=c.length}
 const parsed=await PostalMime.parse(raw,{maxNestingDepth:10,maxHeadersSize:16384,maxPartCount:30});const from=parsed.from?.address?.trim().toLowerCase();if(!from){message.setReject('A valid sender is required.');return}const domain=from.split('@')[1];
 // Only the leading Cloudflare authentication result is trusted. A sender supplied
 // duplicate result cannot supply the pass check after a failed receiver result.
 const auth=(message.headers.get('authentication-results')||'').split(',')[0];
 const aligned=/^mx\.cloudflare\.net\s*;/i.test(auth)&&/;\s*dmarc=pass\b/i.test(auth)&&new RegExp('\\bheader\\.from='+domain.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:[;\\s]|$)','i').test(auth);
 if(!aligned){message.setReject('Sender authentication could not be verified. Use Help and support in Vimbre.');return}
 if(parsed.attachments.length||!parsed.text?.trim()||parsed.text.length>10000){message.setReject('Send plain text up to 10000 characters without attachments.');return}
 if(message.headers.get('auto-submitted')&&message.headers.get('auto-submitted')!=='no'){message.setReject('Automated messages are not accepted.');return}
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',raw))].map(n=>n.toString(16).padStart(2,'0')).join('');const body=JSON.stringify({verified:true,from,to:message.to.toLowerCase(),subject:parsed.subject?.trim()||'Support request',body:parsed.text.trim(),message_hash:hash}),timestamp=String(Math.floor(Date.now()/1000));const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.VIMBRE_SUPPORT_INBOUND_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=[...new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+body)))].map(n=>n.toString(16).padStart(2,'0')).join('');
 const response=await fetch('https://ijyjrooarwoafkykvzjp.supabase.co/functions/v1/console-support-inbound',{method:'POST',headers:{'Content-Type':'application/json','x-vimbre-timestamp':timestamp,'x-vimbre-signature':signature},body,signal:AbortSignal.timeout(15000),redirect:'error'});if(!response.ok)message.setReject('Your message could not be accepted. Open Help and support in Vimbre.');
}}
