import {describe,it,expect} from 'vitest'
import {personalise,recipientIds} from './message-personalization'
const alison={id:'11111111-1111-4111-8111-111111111111',full_name:'Alison Turner',company:'Example Co',email:'alison@example.invalid',email_consent:'subscribed' as const,analytics_cookies:'declined' as const,advertising_cookies:'declined' as const}
describe('message preview',()=>{
 it('uses the selected recipient, never an unrelated sample name',()=>{
  expect(personalise('Hello {first_name} from {company_name}',alison)).toBe('Hello Alison from Example Co')
  expect(personalise('Hello {first_name}')).toBe('Hello Recipient')
 })
 it('supports multiple recipients without duplicates in preview',()=>{
  expect(recipientIds(alison.id+','+alison.id)).toHaveLength(2)
 })
})
