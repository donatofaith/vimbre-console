import {useCallback,useEffect,useLayoutEffect,useRef} from 'react'
import type {ReactNode} from 'react'
/* Details beside a list. On narrow screens the panel takes the whole page. */
export function SidePanel({title,detail,badge,square,onClose,children}:{title:string;detail?:ReactNode;badge:string;square?:boolean;onClose:()=>void;children:ReactNode}){
 const heading=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{heading.current?.focus({preventScroll:true})},[])
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented)onClose()};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[onClose])
 return <aside className="person-panel" aria-labelledby="panel-title">
  <div className="person-panel-head"><span className={'person-avatar'+(square?' is-square':'')} aria-hidden="true">{badge}</span><div><h2 id="panel-title" tabIndex={-1} ref={heading}>{title}</h2>{detail&&<p>{detail}</p>}</div><button className="panel-close" aria-label="Close details" onClick={onClose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
  {children}
 </aside>
}
/* Puts focus and scroll back on the row that opened the panel. Rows carry data-row. */
export function useReturnToList(selected:string){
 const list=useRef<HTMLDivElement>(null),opener=useRef<HTMLElement|null>(null),scroll=useRef(0),previous=useRef(selected)
 const remember=useCallback((id:string)=>{const from=document.activeElement;opener.current=from instanceof HTMLElement&&from.dataset.row===id?from:null;if(!previous.current)scroll.current=window.scrollY},[])
 useLayoutEffect(()=>{
  const id=previous.current;previous.current=selected
  if(!id||selected)return
  const back=opener.current?.isConnected?opener.current:list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)
  window.scrollTo(0,scroll.current);back?.focus({preventScroll:true})
 },[selected])
 return {list,remember}
}
