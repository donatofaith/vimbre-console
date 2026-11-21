import {describe,expect,it} from 'vitest'
import {renderSupportReplyEmail} from './support-email'

describe('Support reply email',()=>{
 it('renders branded HTML and text without exposing backend routes',()=>{
  const mail=renderSupportReplyEmail({name:'Donato',ticketNumber:42,ticketId:'11111111-1111-1111-1111-111111111111'})
  expect(mail.htmlContent).toContain('https://vimbre.com/favicon-192.png')
  expect(mail.htmlContent).toContain('View support reply')
  expect(mail.textContent).toContain('Hello Donato,')
  expect(mail.htmlContent+mail.textContent).not.toContain('supabase.co')
 })
 it('escapes the recipient and encodes the ticket link',()=>{
  const mail=renderSupportReplyEmail({name:'<script>',ticketNumber:1,ticketId:'abc&x=y'})
  expect(mail.htmlContent).not.toContain('<script>')
  expect(mail.htmlContent).toContain('abc%26x%3Dy')
 })
})
