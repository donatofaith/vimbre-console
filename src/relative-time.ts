const minute=60_000,hour=60*minute,day=24*hour
const plural=(n:number,unit:string)=>`${n} ${unit}${n===1?'':'s'} ago`
const londonDay=(t:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London'}).format(t)
export function ago(value:string|null|undefined,now=Date.now()){
 const time=Date.parse(value??'')
 if(!Number.isFinite(time))return 'Not recorded'
 const gap=now-time
 if(gap<minute)return 'Just now'
 if(gap<hour)return plural(Math.floor(gap/minute),'minute')
 if(londonDay(time)===londonDay(now))return plural(Math.floor(gap/hour),'hour')
 if(londonDay(time)===londonDay(now-day))return 'Yesterday'
 const sameYear=londonDay(time).slice(0,4)===londonDay(now).slice(0,4)
 return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',...(sameYear?{}:{year:'numeric'}),timeZone:'Europe/London'}).format(time)
}
