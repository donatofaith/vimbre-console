import {describe,it,expect} from 'vitest'
import {messageAudience} from './message-audience'
const id='11111111-1111-4111-8111-111111111111'
describe('company message audience',()=>{
 it.each(['owner','customer_success'])('keeps %s company scoped when a draft is created or reset',role=>{expect(messageAudience(role,'?company='+id)).toEqual({audience:'company',audience_value:id})})
 it('does not give Growth a company send scope from the URL',()=>{expect(messageAudience('growth','?company='+id)).toEqual({audience:'everyone',audience_value:''})})
 it('keeps Support restricted to the ticket person',()=>{expect(messageAudience('support','?company='+id+'&person='+id)).toEqual({audience:'person',audience_value:id})})
 it('does not fall back to everyone for Customer Success with an invalid company',()=>{expect(messageAudience('customer_success','?company=invalid')).toEqual({audience:'company',audience_value:''})})
 it('ignores an invalid company for Owner',()=>{expect(messageAudience('owner','?company=invalid')).toEqual({audience:'everyone',audience_value:''})})
})
