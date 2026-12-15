import {useEffect,useRef,useState} from 'react'
import type {ReactNode} from 'react'
import {editorHtml,paragraphStorage,renderRich,richDocument,validLink} from './blog-rich'

const MARKUP=/\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\+\+([^+\n]+)\+\+/g
export function formattedParagraph(value:string):ReactNode[]{
 const rich=renderRich(value);if(rich)return [rich]
 const parts:ReactNode[]=[];let cursor=0
 for(const match of value.matchAll(MARKUP)){const start=match.index;if(start>cursor)parts.push(value.slice(cursor,start));const key=parts.length
  if(match[1]&&match[2]){const url=validLink(match[2]);parts.push(url?<a key={key} href={url} rel='noopener noreferrer'>{match[1]}</a>:match[0])}
  else if(match[3])parts.push(<strong key={key}>{match[3]}</strong>)
  else if(match[4])parts.push(<em key={key}>{match[4]}</em>)
  else if(match[5])parts.push(<u key={key}>{match[5]}</u>)
  cursor=start+match[0].length
 }
 if(cursor<value.length)parts.push(value.slice(cursor));return parts
}
export function BlogParagraphEditor({paragraphs,onChange,disabled}:{paragraphs:string[];onChange:(paragraphs:string[])=>void;disabled:boolean}){
 const field=useRef<HTMLDivElement>(null),lastEmitted=useRef(''),[notice,setNotice]=useState('')
 const value=JSON.stringify(paragraphs)
 const selectedRange=useRef<Range|null>(null),linkRange=useRef<Range|null>(null)
 const [link,setLink]=useState<{text:string;url:string}|null>(null)
 function rememberSelection(){const selection=window.getSelection();if(!selection?.rangeCount||!field.current)return;const range=selection.getRangeAt(0);if(!range.collapsed&&field.current.contains(range.commonAncestorContainer))selectedRange.current=range.cloneRange()}
 useEffect(()=>{document.addEventListener('selectionchange',rememberSelection);return()=>document.removeEventListener('selectionchange',rememberSelection)},[])
 useEffect(()=>{const node=field.current;if(!node||lastEmitted.current===value)return;node.innerHTML=editorHtml(paragraphs);lastEmitted.current=value;selectedRange.current=null;linkRange.current=null;setLink(null)},[value])
 function record(){const element=field.current;if(!element)return;const next=paragraphStorage(element);if(next.length>30||next.some(v=>v.length>10000)){setNotice('Limit each section to 30 paragraphs or table blocks, with up to 10,000 characters in a block.');return}
   lastEmitted.current=JSON.stringify(next);onChange(next);setNotice('')
 }
 function execute(name:string,argument?:string){if(disabled)return;const editor=field.current,selection=window.getSelection();if(!editor||!selection)return;
  const current=selection.rangeCount?selection.getRangeAt(0):null;
  const range=current&&editor.contains(current.commonAncestorContainer)?current.cloneRange():selectedRange.current?.cloneRange();
  editor.focus({preventScroll:true});
  if(range&&editor.contains(range.commonAncestorContainer)){selection.removeAllRanges();selection.addRange(range)}
  if(name==='italic'&&range&&!range.collapsed&&editor.contains(range.commonAncestorContainer)){
   const node=range.commonAncestorContainer instanceof Element?range.commonAncestorContainer:range.commonAncestorContainer.parentElement;
   const existing=node?.closest('em,i');
   if(existing&&editor.contains(existing)){const parent=existing.parentNode;if(parent){while(existing.firstChild)parent.insertBefore(existing.firstChild,existing);parent.removeChild(existing)}}
   else{const em=document.createElement('em');em.append(range.extractContents());range.insertNode(em);const next=document.createRange();next.selectNodeContents(em);selection.removeAllRanges();selection.addRange(next)}
  }else{if(['bold','underline'].includes(name))document.execCommand('styleWithCSS',false,'false');document.execCommand(name,false,argument)}
  rememberSelection();record()
 }
 function formattingShortcut(e:React.KeyboardEvent<HTMLDivElement>){
  if(disabled||!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey)return;
  const command=({b:'bold',i:'italic',u:'underline'} as Record<string,string>)[e.key.toLowerCase()];
  if(command){e.preventDefault();execute(command)}
 }
 function applyFontSize(delta:number){if(disabled)return;const editor=field.current,selection=window.getSelection();if(!editor||!selection)return;const current=selection.rangeCount?selection.getRangeAt(0):null;const range=current&&!current.collapsed&&editor.contains(current.commonAncestorContainer)?current.cloneRange():selectedRange.current?.cloneRange();if(!range||range.collapsed||!editor.contains(range.commonAncestorContainer)||!range.toString().trim()){setNotice('Select text before changing its size.');return}const block=(node:Node)=>{const element=node instanceof Element?node:node.parentElement;return element?.closest('p,div,li,td,th,blockquote,h3,h4')};if(block(range.startContainer)!==block(range.endContainer)){setNotice('Select text within one paragraph or table cell.');return}const parent=range.startContainer instanceof Element?range.startContainer:range.startContainer.parentElement;const currentSize=Number.parseInt(parent?window.getComputedStyle(parent).fontSize:'15',10)||15;const nextSize=Math.max(12,Math.min(32,currentSize+delta));if(nextSize===currentSize)return;const span=document.createElement('span');span.style.fontSize=nextSize+'px';span.append(range.extractContents());range.insertNode(span);const nextRange=document.createRange();nextRange.selectNodeContents(span);selection.removeAllRanges();selection.addRange(nextRange);rememberSelection();record();setNotice('Text size updated. Save the article to keep the change.')}
 function insertLink(){if(disabled)return;const selection=window.getSelection();const editor=field.current
  if(!selection||!editor){setNotice('Select the words to link first.');return}
  const current=selection.rangeCount?selection.getRangeAt(0):null
  const range=current&&!current.collapsed&&editor.contains(current.commonAncestorContainer)?current.cloneRange():selectedRange.current?.cloneRange()
  if(!range||range.collapsed||!editor.contains(range.commonAncestorContainer)||!range.toString().trim()){setNotice('Select the words to link first.');return}
  const block=(node:Node)=>{const element=node instanceof Element?node:node.parentElement;return element?.closest('p,div,li,td,th,blockquote,h3,h4')}
  if(block(range.startContainer)!==block(range.endContainer)){setNotice('Select words within one paragraph.');return}
  linkRange.current=range;setLink({text:range.toString(),url:''});setNotice('')
 }
 function applyLink(){
  const editor=field.current,range=linkRange.current,url=validLink(link?.url.trim()??'')
  if(!url){setNotice('Enter a valid HTTPS URL.');return}
  if(!editor||!range||range.collapsed||!editor.contains(range.commonAncestorContainer)||range.toString()!==link?.text){setNotice('The selection changed. Cancel and select the words again.');return}
  const intersecting=Array.from(editor.querySelectorAll('a')).filter(a=>range.intersectsNode(a))
  if(intersecting.length){if(intersecting.length===1&&intersecting[0].textContent===range.toString()&&intersecting[0].contains(range.commonAncestorContainer)){intersecting[0].setAttribute('href',url)}else{setNotice('Select unlinked words or the whole existing link.');return}}
  else{const anchor=document.createElement('a');anchor.href=url;anchor.rel='noopener noreferrer';anchor.append(range.extractContents());range.insertNode(anchor)}
  linkRange.current=null;selectedRange.current=null;setLink(null);window.getSelection()?.removeAllRanges();record();setNotice('Link added.')
 }
 function insertTable(){if(disabled)return;const cells='<td>Cell</td><td>Cell</td>';execute('insertHTML','<table><tbody><tr>'+cells+'</tr><tr>'+cells+'</tr></tbody></table><p><br></p>')}
 function currentCell(){let node=window.getSelection()?.anchorNode;let parent=node instanceof Element?node:node?.parentElement;return parent?.closest('td,th') as HTMLTableCellElement|null}
 function addRow(){const cell=currentCell();const row=cell?.closest('tr');if(!row||disabled){setNotice('Place your cursor inside a table first.');return}
   const next=document.createElement('tr');for(let i=0;i<row.cells.length;i++){const td=document.createElement('td');td.textContent='Cell';next.append(td)}row.after(next);record()}
 function addColumn(){const cell=currentCell();const table=cell?.closest('table');if(!table||disabled){setNotice('Place your cursor inside a table first.');return}
   table.querySelectorAll('tr').forEach(row=>{const td=document.createElement('td');td.textContent='Cell';row.append(td)});record()}
 function plainPaste(e:React.ClipboardEvent<HTMLDivElement>){e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));record()}
 return <div className='blog-paragraph-editor blog-rich-editor'>
  <span className='blog-paragraph-label'>Section content</span>
  <div className='blog-format-toolbar' role='toolbar' aria-label='Rich text formatting'>
   <button type='button' disabled={disabled} aria-label='Bold' title='Bold (Ctrl+B)' onMouseDown={e=>e.preventDefault()} onClick={()=>execute('bold')}><strong>B</strong></button>
   <button type='button' disabled={disabled} aria-label='Italic' title='Italic (Ctrl+I)' onMouseDown={e=>e.preventDefault()} onClick={()=>execute('italic')}><em>I</em></button>
   <button type='button' disabled={disabled} aria-label='Underline' title='Underline (Ctrl+U)' onMouseDown={e=>e.preventDefault()} onClick={()=>execute('underline')}><u>U</u></button>
   <button type='button' disabled={disabled} aria-label='Decrease font size' title='Decrease selected text size' onMouseDown={e=>e.preventDefault()} onClick={()=>applyFontSize(-2)}>A−</button>
   <button type='button' disabled={disabled} aria-label='Increase font size' title='Increase selected text size' onMouseDown={e=>e.preventDefault()} onClick={()=>applyFontSize(2)}>A+</button>
   <button type='button' disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={insertLink}>Link</button>
   <button type='button' disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={insertTable}>Insert table</button>
   <button type='button' disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={addRow}>Add row</button>
   <button type='button' disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={addColumn}>Add column</button>
   <button type='button' disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>execute('insertUnorderedList')}>Bullet list</button>
   <button type='button' disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>execute('insertOrderedList')}>Numbered list</button>
  </div>
  <div ref={field} className='blog-rich-surface' role='textbox' aria-label='Section rich text editor' aria-multiline='true' contentEditable={!disabled} suppressContentEditableWarning spellCheck onKeyDown={formattingShortcut} onInput={()=>{selectedRange.current=null;record()}} onMouseUp={rememberSelection} onKeyUp={rememberSelection} onBlur={record} onPaste={plainPaste} data-placeholder='Write your section here, or add an image below.'/>
  {link&&<div className='blog-link-panel' role='group' aria-label='Insert link'><p>Selected text: <strong>{link.text}</strong></p><label>Link URL (HTTPS only)<input type='url' inputMode='url' placeholder='https://example.com' value={link.url} onChange={e=>setLink({...link,url:e.target.value})}/></label><div><button type='button' className='primary' onClick={applyLink}>Apply link</button><button type='button' className='secondary' onClick={()=>{setLink(null);linkRange.current=null;selectedRange.current=null;setNotice('')}}>Cancel</button></div></div>}
  <p className='muted'>Select text to format it. Ctrl+B, Ctrl+I and Ctrl+U work inside the editor. You can also leave this area empty when your section contains an image.</p>
  {notice&&<p className={notice==='Link added.'?'staff-notice':'error'} role='status'>{notice}</p>}
  <div className='blog-format-preview' aria-label='Formatted content preview'><strong>Preview</strong>{paragraphs.map((p,i)=>{const parsed=richDocument(p);return parsed?<div key={i}>{renderRich(p)}</div>:p?<p key={i}>{formattedParagraph(p)}</p>:null})}</div>
 </div>
}
