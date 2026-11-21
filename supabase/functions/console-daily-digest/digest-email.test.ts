import {describe,expect,it} from 'vitest'
import {digestHtml} from './digest-email'

const batch={id:'test',lease:'test',email:'owner@example.com',day:'21 November 2026',payload:{money:{mrr:null,paying_companies:null,ai_cost_usd:0,billing_ready:false},attention:[{name:'Test & Co',detail:'Needs <review>'}],new_companies:1,tickets_waiting:2,snapshot:'Unavailable'}}

describe('Console digest email',()=>{
 it('renders existing numbers and a branded Console link',()=>{
  const html=digestHtml(batch)
  expect(html).toContain('New companies in the last seven days: 1')
  expect(html).toContain('https://admin.vimbre.com')
  expect(html).toContain('https://vimbre.com/favicon-192.png')
  expect(html).not.toContain('supabase.co')
 })
 it('escapes metadata in HTML',()=>{
  const html=digestHtml(batch)
  expect(html).toContain('Test &amp; Co')
  expect(html).toContain('Needs &lt;review&gt;')
 })
})
