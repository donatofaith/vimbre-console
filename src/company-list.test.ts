import {expect,test} from 'vitest'
import {groupCounts,visibleCompanies,type Company} from './company-list'
const company=(name:string,account_status:string,seats_used:number,last_active_at:string|null,plan_name='Free'):Company=>({id:name,name,created_at:'2026-11-01T00:00:00Z',account_status,seats_used,last_active_at,open_tickets:0,plan_name})
const list=[company('Kite','active',4,'2026-12-20T00:00:00Z','Growth'),company('Ada','past_due',9,null),company('Orbit','free',1,'2026-12-24T00:00:00Z'),company('Cedar','trialing',2,'2026-12-01T00:00:00Z','Growth')]
test('every company belongs to exactly one group',()=>{const c=groupCounts(list);expect(c).toEqual({all:4,paying:1,trial:1,attention:1,other:1})})
test('filters and sorting leave the source list alone',()=>{
 expect(visibleCompanies(list,'all','Growth',{key:'name',down:false}).map(c=>c.id)).toEqual(['Cedar','Kite'])
 expect(visibleCompanies(list,'all','',{key:'last_active_at',down:true}).map(c=>c.id)).toEqual(['Orbit','Kite','Cedar','Ada'])
 expect(visibleCompanies(list,'attention','',null).map(c=>c.id)).toEqual(['Ada'])
 expect(list.map(c=>c.id)).toEqual(['Kite','Ada','Orbit','Cedar'])
})
