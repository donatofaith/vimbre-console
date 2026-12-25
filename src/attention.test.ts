import {expect,test} from 'vitest'
import {chartScale,needsAttention,ticketWaiting} from './attention'
const ticket=(n:number,status:string,created_at:string)=>({id:'t'+n,ticket_number:n,subject:'Subject '+n,company_name:'Kite',status,created_at})
test('urgent work comes first and tickets are not listed twice',()=>{
 const tasks=needsAttention([{kind:'seats',name:'Orbit',detail:'19 of 20 seats used',company_id:'c1'},{kind:'ticket',name:'Ticket #4',detail:'Kite'},{kind:'ticket',name:'Ticket #1',detail:'Older'},{kind:'payment',name:'Cedar',detail:'Payment overdue.'}],[ticket(5,'new','2026-12-25T09:00:00Z'),ticket(4,'open','2026-12-24T09:00:00Z'),ticket(3,'resolved','2026-12-23T09:00:00Z')])
 expect(tasks.map(t=>[t.kind,t.name])).toEqual([['payment','Cedar'],['ticket','Kite'],['ticket','Kite'],['ticket','Ticket #1'],['seats','Orbit']])
 expect(tasks[1].detail).toBe('Subject 4')
 expect(tasks.at(-1)?.to).toBe('/companies?company=c1')
})
test('archived, spam and closed tickets leave the list until the customer writes again',()=>{
 const base=ticket(7,'new','2026-12-20T09:00:00Z'),archived_at='2026-12-25T10:00:00Z'
 expect(ticketWaiting(base)).toBe(true)
 expect(ticketWaiting({...base,archived_at,updated_at:archived_at})).toBe(false)
 expect(ticketWaiting({...base,archived_at,updated_at:'2026-12-26T10:00:00Z'})).toBe(true)
 expect(ticketWaiting({...base,spam_at:archived_at})).toBe(false)
 expect(needsAttention([{kind:'ticket',name:'Ticket #7',detail:'Kite'}],[{...base,archived_at,updated_at:archived_at}])).toEqual([])
})
test('chart scale rounds up to readable steps',()=>{expect(chartScale([480])).toEqual({step:200,top:600});expect(chartScale([0])).toEqual({step:.25,top:1})})
