export async function verifyStripe(body:string,header:string,secret:string,now=Date.now()){
 const parts=header.split(',').map(x=>x.split('=')),time=parts.find(x=>x[0]==='t')?.[1],signatures=parts.filter(x=>x[0]==='v1').map(x=>x[1])
 if(!time||!/^\d+$/.test(time)||Math.abs(now/1000-Number(time))>300)return false
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 for(const signature of signatures){if(!/^[a-f0-9]{64}$/.test(signature))continue;const bytes=new Uint8Array(signature.match(/../g)!.map(x=>parseInt(x,16)));if(await crypto.subtle.verify('HMAC',key,bytes,new TextEncoder().encode(time+'.'+body)))return true}return false
}
