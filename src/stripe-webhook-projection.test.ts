import {describe,expect,it} from 'vitest'
import {hasSubscriptionDiscount,consoleSubscriptionStatus} from '../supabase/functions/console-stripe-webhook/projection-policy'

describe('Stripe Console subscription projection',()=>{
 it('accepts standard subscriptions without inflating discounted revenue',()=>{
  expect(consoleSubscriptionStatus('active',{discount:null,discounts:[],items:{data:[{discounts:[]}]}})).toBe('active')
  expect(consoleSubscriptionStatus('trialing',{discounts:[]})).toBe('trialing')
 })
 it('accepts discounted subscriptions for safe reporting but excludes list-price MRR',()=>{
  const cyberMonday={status:'active',discounts:['di_123'],items:{data:[{discounts:[]}]}}
  expect(hasSubscriptionDiscount(cyberMonday)).toBe(true)
  expect(consoleSubscriptionStatus(cyberMonday.status,cyberMonday)).toBe('unknown')
  expect(consoleSubscriptionStatus('trialing',{discount:{id:'di_123'}})).toBe('unknown')
  expect(consoleSubscriptionStatus('active',{items:{data:[{discounts:['di_456']}]}})).toBe('unknown')
 })
 it('fails closed for unknown discount shapes or unsupported Stripe statuses',()=>{
  expect(consoleSubscriptionStatus('active',{discounts:{unexpected:'value'}})).toBe('unknown')
  expect(consoleSubscriptionStatus('paused',{discounts:[]})).toBe('unknown')
  expect(consoleSubscriptionStatus('unknown',{})).toBe('unknown')
 })
})
