import {describe,it,expect,vi} from 'vitest'
import {checkPasswordExposure} from '../src/password-exposure'
describe('Admin console leaked-password screening',()=>{
 it('detects known leaked passwords without transmitting the full hash',async()=>{
  const request=vi.fn().mockResolvedValue(new Response('1E4C9B93F3F0682250B6CF8331B7EE68FD8:1000'))
  expect(await checkPasswordExposure('password',request as typeof fetch)).toBe('compromised')
  expect(request.mock.calls[0][0]).toBe('https://api.pwnedpasswords.com/range/5BAA6')
 })
 it('permits an unknown password',async()=>{
  const request=vi.fn().mockResolvedValue(new Response('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:10'))
  expect(await checkPasswordExposure('password',request as typeof fetch)).toBe('clear')
 })
 it('fails open on a password screening outage',async()=>{
  expect(await checkPasswordExposure('password',vi.fn().mockRejectedValue(Error('offline')) as typeof fetch)).toBe('unavailable')
 })
})
