import {useEffect,useState}from 'react'
import {supabase,message}from './api'
export async function report<T>(page:string,payload:Record<string,unknown>={}):Promise<T>{const {data,error}=await supabase.rpc('console_reports',{p_page:page,p_payload:payload});if(error||!data?.ok)throw Error(message(data?.code||'unavailable'));return data.data as T}
export function useReport<T>(page:string,payload:Record<string,unknown>={}){const [data,setData]=useState<T|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);const key=JSON.stringify(payload);useEffect(()=>{let live=true;setLoading(true);setError('');void report<T>(page,JSON.parse(key)).then(d=>{if(live)setData(d)}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[page,key,revision]);return{data,error,loading,refresh:()=>setRevision(n=>n+1)}}
export const money=(minor:number|null|undefined,currency='GBP')=>minor==null?'Not available':new Intl.NumberFormat('en-GB',{style:'currency',currency}).format(minor/100)
export const percent=(n:number|null|undefined)=>n==null?'Not available':new Intl.NumberFormat('en-GB',{maximumFractionDigits:1}).format(n)+'%'
export const ratio=(n:number,d:number)=>d?percent(100*n/d):'Not available'
export const snapshot=(s:string)=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(s))
export function ReportHeading({title,refresh}:{title:string;refresh:()=>void}){return <div className="page-heading"><h1 id="page-title" tabIndex={-1}>{title}</h1><button className="secondary" onClick={refresh}>Refresh</button></div>}
export function ReportState({error,loading}:{error:string;loading:boolean}){return error?<p className="error" role="alert">{error}</p>:loading?<p role="status">Loading report…</p>:null}
export function LineChart({series,label,projection=false}:{series:{label:string;value:number|null}[];label:string;projection?:boolean}){
 const points=series.filter(x=>x.value!==null)
 if(points.length<2)return <p className="chart-empty">The chart starts once there are two recorded dates.</p>
 const values=points.map(x=>x.value as number),max=Math.max(1,...values),min=Math.min(0,...values)
 const x=(i:number)=>i*640/(points.length-1),y=(n:number)=>158-(n-min)/(max-min)*150
 const line=values.map((v,i)=>`${x(i)},${y(v)}`).join(' '),day=(value:string)=>/^\d{4}-\d{2}-\d{2}/.test(value)?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value)):value
 return <figure className="report-chart"><div className="chart-scale" aria-hidden="true"><span>{money(max)}</span></div><svg viewBox="0 0 640 160" preserveAspectRatio="none" role="img" aria-label={label}><title>{label}</title><path className="chart-grid" d="M0 8H640M0 83H640M0 158H640"/><polygon className="chart-area" points={`0,158 ${line} 640,158`}/><polyline className="chart-line" points={line} strokeDasharray={projection?'7 5':undefined}/></svg><div className="chart-scale" aria-hidden="true"><span>{day(points[0].label)}</span><span>{day(points.at(-1)!.label)}</span></div><figcaption className="sr-only">{label}</figcaption></figure>
}
