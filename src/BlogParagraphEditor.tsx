import {useRef} from 'react'
import type {ReactNode} from 'react'

const MARKUP = /\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\+\+([^+\n]+)\+\+/g

export function formattedParagraph(value:string):ReactNode[] {
  const parts:ReactNode[]=[]
  let cursor=0
  for (const match of value.matchAll(MARKUP)) {
    const start=match.index
    if (start>cursor) parts.push(value.slice(cursor,start))
    const key=parts.length
    if (match[1]&&match[2]) {
      try {
        const url=new URL(match[2])
        if (url.protocol==='https:'&&!url.username&&!url.password) parts.push(<a key={key} href={url.href} rel="noopener noreferrer">{match[1]}</a>)
        else parts.push(match[0])
      } catch { parts.push(match[0]) }
    } else if (match[3]) parts.push(<strong key={key}>{match[3]}</strong>)
    else if (match[4]) parts.push(<em key={key}>{match[4]}</em>)
    else if (match[5]) parts.push(<u key={key}>{match[5]}</u>)
    cursor=start+match[0].length
  }
  if (cursor<value.length) parts.push(value.slice(cursor))
  return parts
}

export function BlogParagraphEditor({paragraphs,onChange,disabled}:{paragraphs:string[];onChange:(paragraphs:string[])=>void;disabled:boolean}) {
  const field=useRef<HTMLTextAreaElement>(null)
  const value=paragraphs.join('\n\n')
  function insert(before:string,after:string,placeholder:string) {
    const input=field.current
    if (!input) return
    const start=input.selectionStart,end=input.selectionEnd
    const selected=value.slice(start,end)||placeholder
    const next=value.slice(0,start)+before+selected+after+value.slice(end)
    onChange(next.split(/\n\s*\n/))
    requestAnimationFrame(()=>{input.focus();input.setSelectionRange(start+before.length,start+before.length+selected.length)})
  }
  function link() {
    const input=field.current
    if (!input) return
    const selected=value.slice(input.selectionStart,input.selectionEnd)
    if (!selected||selected.includes('\n')) {window.alert('Select the text you want to link first.');return}
    const raw=window.prompt('Link URL (HTTPS only)')
    if (raw===null) return
    try {
      const url=new URL(raw.trim())
      if(url.protocol!=='https:'||url.username||url.password||/[\s)]/.test(raw)) throw Error()
      insert('[',']('+url.href+')',selected)
    } catch {window.alert('Enter a valid HTTPS link without spaces or parentheses.')}
  }
  return <div className="blog-paragraph-editor">
    <span className="blog-paragraph-label">Paragraphs</span>
    <div className="blog-format-toolbar" role="toolbar" aria-label="Paragraph formatting">
      <button type="button" disabled={disabled} aria-label="Bold" title="Bold" onMouseDown={e=>e.preventDefault()} onClick={()=>insert('**','**','bold text')}><strong>B</strong></button>
      <button type="button" disabled={disabled} aria-label="Italic" title="Italic" onMouseDown={e=>e.preventDefault()} onClick={()=>insert('*','*','italic text')}><em>I</em></button>
      <button type="button" disabled={disabled} aria-label="Underline" title="Underline" onMouseDown={e=>e.preventDefault()} onClick={()=>insert('++','++','underlined text')}><u>U</u></button>
      <button type="button" disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={link}>Link</button>
    </div>
    <textarea ref={field} required rows={7} aria-label="Paragraphs" value={value} onChange={e=>onChange(e.target.value.split(/\n\s*\n/))}/>
    <p className="muted">Separate paragraphs with a blank line. Select text, then choose a formatting button.</p>
    <div className="blog-format-preview" aria-label="Formatted paragraph preview"><strong>Preview</strong>{paragraphs.filter(Boolean).map((p,i)=><p key={i}>{formattedParagraph(p)}</p>)}</div>
  </div>
}
