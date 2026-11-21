import {describe,expect,it} from 'vitest'
import {renderMessageEmail} from './email-template'

describe('Console email',()=>{
 const unsubscribe='https://vimbre.com/email/unsubscribe?unsubscribe='+'a'.repeat(64)
 it('uses Vimbre branding and keeps the opt-out URL behind a labelled link',()=>{
  const result=renderMessageEmail({title:'A message for Donato',body:'Hello Donato,\n\nYour update is ready.',link:'/app/updates'},unsubscribe)
  expect(result.htmlContent).toContain('https://vimbre.com/favicon-192.png')
  expect(result.htmlContent).toContain('#2563eb')
  expect(result.htmlContent).toContain('>Unsubscribe from optional emails</a>')
  expect(result.htmlContent).not.toContain('Hello Faith')
  expect(result.htmlContent).toContain('Hello Donato,')
  expect(result.textContent.match(/Hello Donato/g)).toHaveLength(1)
  expect(result.htmlContent).toContain('href="'+unsubscribe+'"')
  expect(result.textContent).toContain(unsubscribe)
  expect(result.htmlContent+result.textContent).not.toContain('supabase.co')
 })
 it('escapes staff-authored content and rejects external destinations',()=>{
  const result=renderMessageEmail({title:'<script>alert(1)</script>',body:'<img src=x onerror=alert(1)>',link:'//evil.test'},unsubscribe)
  expect(result.htmlContent).not.toContain('<script>')
  expect(result.htmlContent).not.toContain('<img src=x')
  expect(result.htmlContent).toContain('href="https://vimbre.com/app/updates"')
 })
})
