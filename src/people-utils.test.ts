import {expect,test} from 'vitest'
import {initials,roleCounts,signInSummary,type Person} from './people-utils'
const person=(role:string,last_sign_in_at:string|null):Person=>({id:role+last_sign_in_at,full_name:'Ada Obi',email:'ada@example.invalid',company:'Northgate',role,last_sign_in_at})
test('people summary counts only the supplied people',()=>{
 const people=[person('manager','2026-12-24T00:00:00Z'),person('employee','2026-11-01T00:00:00Z'),person('employee',null)]
 expect(signInSummary(people,Date.parse('2026-12-25T00:00:00Z'))).toEqual({recent:1,never:1})
 expect(roleCounts(people)).toEqual([{role:'employee',count:2},{role:'manager',count:1}])
})
test('initials handle single, long and empty names',()=>{
 expect([initials('Ada'),initials('ada mary obi'),initials('  ')]).toEqual(['A','AM','?'])
})
