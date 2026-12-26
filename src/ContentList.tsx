import type {ReactNode} from 'react'
import './companies.css'
import './people.css'
export type ContentRow={id:string;title:string;detail?:ReactNode;status:string;note?:string}
const tones:Record<string,string>={published:'paying',shortlisted:'paying',new:'attention',reviewing:'trial',contacted:'trial'}
export const statusName=(status:string)=>status[0].toUpperCase()+status.slice(1)
export function ContentStatus({status}:{status:string}){return <span className={'company-state is-'+(tones[status]??'other')}>{statusName(status)}</span>}
/* One row per page, article, opening or application. The whole row opens it. */
export function ContentList({heading,action,rows,onOpen}:{heading:string;action:string;rows:ContentRow[];onOpen:(id:string)=>void}){
 return <table className="users-table content-rows"><thead><tr><th scope="col">{heading}</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead><tbody>{rows.map(row=><tr key={row.id} onClick={e=>{if(!(e.target as HTMLElement).closest('button'))onOpen(row.id)}}><td data-label="Name"><strong id={'row-'+row.id}>{row.title}</strong>{row.detail&&<span className="person-email">{row.detail}</span>}</td><td data-label="Status"><ContentStatus status={row.status}/>{row.note&&<span className="content-note">{row.note}</span>}</td><td data-label="Action"><button type="button" className="link-button" aria-describedby={'row-'+row.id} onClick={()=>onOpen(row.id)}>{action}</button></td></tr>)}</tbody></table>
}
/* Hidden when everything already fits on one page. */
export function Pager({page,more,onPage}:{page:number;more:boolean;onPage:(page:number)=>void}){
 if(!page&&!more)return null
 return <nav className="pagination" aria-label="Result pages"><span>Page {page+1}</span><button type="button" className="secondary" disabled={!page} onClick={()=>onPage(page-1)}>Previous</button><button type="button" className="secondary" disabled={!more} onClick={()=>onPage(page+1)}>Next</button></nav>
}
export function ConfirmDialog({title,children,confirm,danger,busy,onConfirm,onCancel}:{title:string;children:ReactNode;confirm:string;danger?:boolean;busy:boolean;onConfirm:()=>void;onCancel:()=>void}){
 return <div className="website-confirm" role="alertdialog" aria-modal="true" aria-labelledby="website-confirm-title" aria-describedby="website-confirm-description" onKeyDown={e=>{if(e.key==='Escape'&&!busy)onCancel()}}><div className="website-confirm-panel"><h2 id="website-confirm-title">{title}</h2><p id="website-confirm-description">{children}</p><div className="website-confirm-actions"><button className="secondary" type="button" disabled={busy} onClick={onCancel}>Cancel</button><button className={danger?'danger':'primary'} type="button" disabled={busy} autoFocus onClick={onConfirm}>{busy?'Please wait…':confirm}</button></div></div></div>
}
