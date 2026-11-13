// k-anonymity breach check: send only the first five SHA-1 hex digits.
export type PasswordExposure = 'compromised' | 'clear' | 'unavailable'
export async function checkPasswordExposure(password:string,fetcher:typeof fetch=fetch):Promise<PasswordExposure>{
 try {
  const bytes=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(password))
  const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()
  const response=await fetcher('https://api.pwnedpasswords.com/range/'+hash.slice(0,5),{
   headers:{'Add-Padding':'true'},signal:AbortSignal.timeout(8000),cache:'no-store'
  })
  if(!response.ok)return 'unavailable'
  const suffix=hash.slice(5)
  const known=(await response.text()).split(/\r?\n/).some(line=>line.slice(0,35).toUpperCase()===suffix&&line[35]===':'&&Number(line.slice(36))>0)
  return known?'compromised':'clear'
 } catch {return 'unavailable'}
}
