import {describe,it,expect} from 'vitest'
import {verifyStripe} from '../supabase/functions/console-stripe-webhook/verify'

async function signedHeader(body:string,secret:string,seconds:number){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(seconds+'.'+body))
 const digest=Array.from(new Uint8Array(signature),b=>b.toString(16).padStart(2,'0')).join('')
 return 't='+seconds+',v1='+digest
}
describe('actual cryptographic Stripe signature verification',()=>{
 const key='whsec_vimbre_test_fixture_only'
 const now=Date.parse('2026-11-20T12:00:00Z')
 const seconds=Math.floor(now/1000)
 const payload=JSON.stringify({id:'evt_fixture',type:'invoice.paid',data:{object:{id:'in_fixture'}}})
 it('accepts a correctly signed event within the five-minute tolerance',async()=>{
  expect(await verifyStripe(payload,await signedHeader(payload,key,seconds),key,now)).toBe(true)
  expect(await verifyStripe(payload,await signedHeader(payload,key,seconds-299),key,now)).toBe(true)
 })
 it('rejects a tampered invoice body and a wrong signing secret',async()=>{
  const header=await signedHeader(payload,key,seconds)
  expect(await verifyStripe(payload.replace('invoice.paid','invoice.payment_failed'),header,key,now)).toBe(false)
  expect(await verifyStripe(payload,header,'whsec_wrong',now)).toBe(false)
 })
 it('rejects expired, future, malformed, and non-v1 signatures',async()=>{
  expect(await verifyStripe(payload,await signedHeader(payload,key,seconds-301),key,now)).toBe(false)
  expect(await verifyStripe(payload,await signedHeader(payload,key,seconds+301),key,now)).toBe(false)
  expect(await verifyStripe(payload,'t=broken,v1=deadbeef',key,now)).toBe(false)
  expect(await verifyStripe(payload,'t='+seconds+',v0=irrelevant',key,now)).toBe(false)
 })
})
