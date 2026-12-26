export type TrendPoint={day:string;value:number|null}
export function todayValue(key:string,value:number|null){return value===null?'Not available':key==='monthly_billing'?new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(value/100):key==='ai_cost_usd'?new Intl.NumberFormat('en-GB',{style:'currency',currency:'USD'}).format(value):new Intl.NumberFormat('en-GB').format(value)}
