import {expect,test} from 'vitest'
import {pages} from './permissions'
import {canOpen,lastPages,mainPages,navigationGroups} from './navigation'
test('every page appears in the menu exactly once',()=>{
 const listed=[...mainPages,...navigationGroups.flatMap(g=>g.ids),...lastPages]
 expect([...listed].sort()).toEqual(pages.map(p=>p.id as string).sort())
})
test('restricted pages stay hidden even with a stray permission',()=>{
 const permissions={marketing:'full',messages:'full',people:'view'}
 expect(canOpen('marketing',{role:'support',permissions})).toBe(false)
 expect(canOpen('messages',{role:'support',permissions})).toBe(false)
 expect(canOpen('people',{role:'support',permissions})).toBe(true)
 expect(canOpen('money',{role:'support',permissions})).toBe(false)
})
