import {describe,expect,it} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {encodeDocument,richDocument,richHtml,renderRich,validLink,editorHtml,inlineStyles} from './blog-rich'
describe('structured blog editor serialization',()=>{
 it('round-trips nested inline styling as safe HTML',()=>{
  const value=encodeDocument([{type:'p',children:[{type:'strong',children:[{type:'text',text:'Bold'}]},{type:'em',children:[{type:'text',text:' italic'}]},{type:'u',children:[{type:'text',text:' underline'}]}]}])
  expect(richDocument(value)?.blocks).toHaveLength(1)
  const html=renderToStaticMarkup(<>{renderRich(value)}</>)
  expect(html).toContain('<strong>Bold</strong>');expect(html).toContain('<em> italic</em>');expect(html).toContain('<u> underline</u>')
 })
 it('round-trips bounded font sizes through the rich document renderers',()=>{const value=encodeDocument([{type:'p',children:[{type:'span',size:22,children:[{type:'text',text:'Larger'}]}]}]);expect(richHtml(richDocument(value)!.blocks)).toContain('<span style="font-size:22px">Larger</span>');expect(renderToStaticMarkup(<>{renderRich(value)}</>)).toContain('style="font-size:22px"');expect(richHtml([{type:'span',size:99,children:[{type:'text',text:'Text'}]}])).toBe('Text')})
 it('renders editable tables with semantic cells',()=>{
  const blocks=[{type:'table',children:[{type:'tbody',children:[{type:'tr',children:[{type:'td',children:[{type:'text',text:'Task'}]},{type:'td',children:[{type:'text',text:'Owner'}]}]}]}]}]
  const html=richHtml(blocks)
  expect(html).toContain('<table>');expect(html).toContain('<tr>');expect(html).toContain('<td>Owner</td>')
 })
 it('preserves image-only sections with a valid empty rich document',()=>{
  const value=encodeDocument([]);expect(value.length).toBeGreaterThan(1);expect(richDocument(value)?.blocks).toEqual([]);expect(editorHtml([value])).toBe('')
 })
 it('does not allow credentials or javascript links',()=>{
  expect(validLink('javascript:alert(1)')).toBeNull()
  expect(validLink('https://u:pw@example.com')).toBeNull()
  expect(richHtml([{type:'a',href:'javascript:alert(1)',children:[{type:'text',text:'safe'}]}])).toBe('safe')
 })
 it('escapes script markup and does not render script nodes from rich content',()=>{
  const h=richHtml([{type:'p',children:[{type:'text',text:'<img onerror=alert(1)>'}]}]);expect(h).toContain('&lt;img');expect(h).not.toContain('<img')
 })
})

it('retains italic when the browser combines bold, italic and underline in a span',()=>{
 const styled=inlineStyles([{type:'text',text:'selected text'}],'font-weight: 700; font-style: italic; text-decoration-line: underline')
 expect(richHtml(styled)).toBe('<u><em><strong>selected text</strong></em></u>')
 expect(richHtml(inlineStyles([{type:'text',text:'plain'}],'font-style: normal'))).toBe('plain')
})
