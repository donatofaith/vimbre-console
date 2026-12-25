import {useEffect,useRef} from 'react'
/* Keeps the chosen tab in view when a row of tabs is wider than a phone. */
export function useVisibleTab<T extends HTMLElement>(value:string){
 const row=useRef<T>(null)
 useEffect(()=>{const box=row.current,tab=box?.querySelector<HTMLElement>('[aria-current=page],[aria-pressed=true]');if(box&&tab)box.scrollLeft+=tab.getBoundingClientRect().left-box.getBoundingClientRect().left-(box.clientWidth-tab.offsetWidth)/2},[value])
 return row
}
