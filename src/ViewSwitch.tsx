import {useState} from 'react'
export type View='table'|'cards'
export function useView(key:string):[View,(view:View)=>void]{
 const [view,setView]=useState<View>(()=>localStorage.getItem(key)==='cards'?'cards':'table')
 return [view,next=>{localStorage.setItem(key,next);setView(next)}]
}
export function ViewSwitch({view,onChange}:{view:View;onChange:(view:View)=>void}){return <div className="view-switch" role="group" aria-label="Layout"><button type="button" aria-pressed={view==='table'} onClick={()=>onChange('table')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>Table</button><button type="button" aria-pressed={view==='cards'} onClick={()=>onChange('cards')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>Cards</button></div>}
