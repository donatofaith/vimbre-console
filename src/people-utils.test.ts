import {expect,test} from 'vitest'
import {activityCounts,initials,roleCounts,visiblePeople,type Person} from './people-utils'
import {ago} from './relative-time'
const now=Date.parse('2026-12-25T12:00:00Z')
const person=(full_name:string,role:string,company:string,last_sign_in_at:string|null):Person=>({id:full_name,full_name,email:'a@example.invalid',company,role,last_sign_in_at})
const people=[person('Bola','manager','Kite','2026-12-24T00:00:00Z'),person('Ada','employee','Northgate','2026-11-01T00:00:00Z'),person('Chi','employee','Kite',null)]
test('counts cover only the supplied people',()=>{
 expect(activityCounts(people,now)).toEqual({all:3,active:1,quiet:1,never:1})
 expect(roleCounts(people)).toEqual([{role:'employee',count:2},{role:'manager',count:1}])
})
test('filters and sorting combine without changing the source list',()=>{
 const base={activity:'all' as const,role:'',company:'',sort:null}
 expect(visiblePeople(people,{...base,company:'Kite',role:'employee'},now).map(p=>p.id)).toEqual(['Chi'])
 expect(visiblePeople(people,{...base,sort:{key:'full_name',down:false}},now).map(p=>p.id)).toEqual(['Ada','Bola','Chi'])
 expect(visiblePeople(people,{...base,sort:{key:'last_sign_in_at',down:true}},now).map(p=>p.id)).toEqual(['Bola','Ada','Chi'])
 expect(people.map(p=>p.id)).toEqual(['Bola','Ada','Chi'])
})
test('initials handle single, long and empty names',()=>{expect([initials('Ada'),initials('ada mary obi'),initials('  ')]).toEqual(['A','AM','?'])})
test('relative times read naturally',()=>{
 expect(ago('2026-12-25T11:59:40Z',now)).toBe('Just now')
 expect(ago('2026-12-25T11:59:00Z',now)).toBe('1 minute ago')
 expect(ago('2026-12-25T08:00:00Z',now)).toBe('4 hours ago')
 expect(ago('2026-12-24T23:00:00Z',now)).toBe('Yesterday')
 expect(ago('2026-12-19T10:00:00Z',now)).toBe('19 Dec')
 expect(ago('2025-12-19T10:00:00Z',now)).toBe('19 Dec 2025')
 expect(ago(null,now)).toBe('Not recorded')
})
