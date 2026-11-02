export type TrendPoint={day:string;value:number|null}
export function trendSegments(series:TrendPoint[]){
 const known=series.filter(p=>p.value!==null&&Number.isFinite(p.value))
 if(known.length<2)return []
 const min=Math.min(0,...known.map(p=>p.value!)),max=Math.max(1,...known.map(p=>p.value!))
 const segments:string[][]=[];let segment:string[]=[]
 series.forEach((p,i)=>{if(p.value===null||!Number.isFinite(p.value)){if(segment.length)segments.push(segment);segment=[];return}segment.push(`${4+i*232/Math.max(1,series.length-1)},${48-(p.value-min)*40/(max-min)}`)})
 if(segment.length)segments.push(segment)
 return segments
}
export function todayValue(key:string,value:number|null){return value===null?'Not available':key==='monthly_billing'?new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(value/100):key==='ai_cost_usd'?new Intl.NumberFormat('en-GB',{style:'currency',currency:'USD'}).format(value):new Intl.NumberFormat('en-GB').format(value)}
