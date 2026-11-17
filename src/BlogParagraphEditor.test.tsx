import {describe,expect,it} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {formattedParagraph} from './BlogParagraphEditor'

describe('blog paragraph formatting',()=>{
  it('keeps existing plain paragraphs unchanged',()=>{
    expect(renderToStaticMarkup(<p>{formattedParagraph('A handover keeps work clear.')}</p>)).toBe('<p>A handover keeps work clear.</p>')
  })
  it('renders supported formatting without trusting other HTML',()=>{
    const html=renderToStaticMarkup(<p>{formattedParagraph('**Bold** *italic* ++underlined++ [guide](https://example.com/guide) <script>')}</p>)
    expect(html).toContain('<strong>Bold</strong>')
    expect(html).toContain('<em>italic</em>')
    expect(html).toContain('<u>underlined</u>')
    expect(html).toContain('href="https://example.com/guide"')
    expect(html).toContain('&lt;script&gt;')
  })
  it('does not make credential-bearing links clickable',()=>{
    const html=renderToStaticMarkup(<p>{formattedParagraph('[unsafe](https://name:secret@example.com/)')}</p>)
    expect(html).not.toContain('<a ')
  })
})
