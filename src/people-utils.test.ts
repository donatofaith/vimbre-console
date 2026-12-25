import {expect,test} from 'vitest'
import {activityOf,initials,nextSort,orderRoles,plural} from './people-utils'
import {ago} from './relative-time'
const now=Date.parse('2026-12-25T12:00:00Z')
const seen=(last_sign_in_at:string|null)=>activityOf({id:'1',full_name:'Ada',email:'a@example.invalid',company:'Kite',role:'manager',last_sign_in_at},now)
test('activity follows the 14 day rule',()=>{expect([seen('2026-12-11T12:00:00Z'),seen('2026-12-11T11:59:59Z'),seen(null)]).toEqual(['active','quiet','never'])})
test('roles keep one order and unknown roles go last',()=>{expect(orderRoles([{role:'other',count:1},{role:'hr_admin',count:2},{role:'employee',count:3}]).map(r=>r.role)).toEqual(['employee','hr_admin','other'])})
test('sorting starts with the most useful direction and then flips',()=>{
 expect(nextSort({key:'role',down:false},'last_sign_in_at')).toEqual({key:'last_sign_in_at',down:true})
 expect(nextSort({key:'last_sign_in_at',down:true},'last_sign_in_at').down).toBe(false)
 expect(nextSort({key:'role',down:true},'full_name').down).toBe(false)
})
test('counts read naturally',()=>{expect([plural(1,'person','people'),plural(1248,'person','people')]).toEqual(['1 person','1,248 people'])})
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
