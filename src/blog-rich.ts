import { createElement } from 'react'
import type { ReactNode } from 'react'

export const RICH_PREFIX='@vimbre-rich-v1:'
export type RichNode={type:string;text?:string;href?:string;size?:number;children?:RichNode[]}
export type RichDocument={blocks:RichNode[]}
const supported=new Set(['p','div','strong','em','u','a','br','table','tbody','thead','tr','td','th','ul','ol','li','blockquote','h3','h4','span'])
export function isRich(value:string){return value.startsWith(RICH_PREFIX)}
export function validLink(value:string):string|null{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}}
export function richDocument(value:string):RichDocument|null{
 if(!isRich(value))return null
 try{const d=JSON.parse(value.slice(RICH_PREFIX.length));if(!d||!Array.isArray(d.blocks))return null;return {blocks:d.blocks as RichNode[]}}catch{return null}
}
export function encodeDocument(blocks:RichNode[]):string{return RICH_PREFIX+JSON.stringify({blocks})}
export function inlineStyles(children:RichNode[],css:string,semanticTag='span'):RichNode[]{
 let result=children
 if(semanticTag!=='strong'&&/font-weight:\s*(?:bold|[6-9]00)\b/i.test(css))result=[{type:'strong',children:result}]
 if(semanticTag!=='em'&&/font-style:\s*(?:italic|oblique)\b/i.test(css))result=[{type:'em',children:result}]
 if(semanticTag!=='u'&&/text-decoration(?:-line)?:[^;]*\bunderline\b/i.test(css))result=[{type:'u',children:result}]
 return result
}
function norm(type:string):string{const tag=type.toLowerCase();return ({b:'strong',i:'em',div:'p'} as Record<string,string>)[tag]??tag}
export function fromDom(node:Node,depth=0):RichNode[]{
 if(depth>18)return []
 if(node.nodeType===Node.TEXT_NODE){const text=node.textContent??'';return text?[{type:'text',text}]:[]}
 if(node.nodeType!==Node.ELEMENT_NODE)return []
 const element=node as HTMLElement;const tag=norm(element.tagName)
 if(['script','style','iframe','object','svg','img','video','audio'].includes(tag))return []
 const children=Array.from(node.childNodes).flatMap(child=>fromDom(child,depth+1))
 const formatted=inlineStyles(children,element.getAttribute('style')??'',tag)
 if(tag==='span'){const size=Number.parseInt(element.style.fontSize,10);return size>=12&&size<=32?[{type:'span',size,children:formatted}]:formatted}
 if(!supported.has(tag))return formatted
 if(tag==='br')return [{type:'br'}]
 if(tag==='a'){const href=validLink(element.getAttribute('href')??'');return href?[{type:'a',href,children:formatted}]:formatted}
 return [{type:tag,children:formatted}]
}
export function domBlocks(root:HTMLElement):RichNode[]{
 const blocks:RichNode[]=[],inline:RichNode[]=[]
 const blockTags=new Set(['p','div','table','ul','ol','blockquote','h3','h4'])
 function flush(){if(inline.length){blocks.push({type:'p',children:inline.splice(0)})}}
 for(const child of Array.from(root.childNodes)){
  for(const node of fromDom(child)){
   if(blockTags.has(node.type)){flush();blocks.push(node)}
   else inline.push(node)
  }
 }
 flush()
 return blocks
}
function escapeHtml(value:string){return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')}
export function richHtml(nodes:RichNode[],depth=0):string{if(depth>18)return '';return nodes.map(node=>{
 const type=norm(String(node?.type??''));
 if(type==='text')return escapeHtml(String(node.text??''))
 if(type==='br')return '<br>'
 if(!supported.has(type))return richHtml(Array.isArray(node.children)?node.children:[],depth+1)
 const content=richHtml(Array.isArray(node.children)?node.children:[],depth+1)
 if(type==='a'){const url=validLink(String(node.href??''));return url?'<a href="'+escapeHtml(url)+'" rel="noopener noreferrer">'+content+'</a>':content}
 if(type==='span'){const size=Number(node.size);return Number.isInteger(size)&&size>=12&&size<=32?'<span style="font-size:'+size+'px">'+content+'</span>':content}
 return '<'+type+'>'+content+'</'+type+'>'
 }).join('')}
export function renderRich(value:string):ReactNode|null {const parsed=richDocument(value);if(!parsed)return null
 const render=(node:RichNode,key:string,depth=0):ReactNode=>{if(depth>18)return null
   const type=norm(String(node?.type??''));if(type==='text')return String(node.text??'')
   if(type==='br')return createElement('br',{key})
   const children=Array.isArray(node.children)?node.children.map((child,i)=>render(child,key+'-'+i,depth+1)):[]
   if(!supported.has(type))return children
   if(type==='a'){const url=validLink(String(node.href??''));return url?createElement('a',{key,href:url,rel:'noopener noreferrer'},...children):children}
   if(type==='span'){const size=Number(node.size);return Number.isInteger(size)&&size>=12&&size<=32?createElement('span',{key,style:{fontSize:size+'px'}},...children):children}
   return createElement(type,{key},...children)
 }
 return createElement('div',{className:'blog-rich-content'},...parsed.blocks.map((node,i)=>render(node,String(i))))
}
export function legacyHtml(values:string[]):string{
 const pattern=/\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\+\+([^+\n]+)\+\+/g
 return values.filter(Boolean).map(v=>{let output='',cursor=0;for(const m of v.matchAll(pattern)){
  output+=escapeHtml(v.slice(cursor,m.index));
  const href=m[1]&&m[2]?validLink(m[2]):null
  if(href)output+='<a href="'+escapeHtml(href)+'">'+escapeHtml(m[1])+'</a>'
  else if(m[3])output+='<strong>'+escapeHtml(m[3])+'</strong>'
  else if(m[4])output+='<em>'+escapeHtml(m[4])+'</em>'
  else if(m[5])output+='<u>'+escapeHtml(m[5])+'</u>'
  else output+=escapeHtml(m[0]);cursor=m.index+m[0].length}
  return '<p>'+output+escapeHtml(v.slice(cursor))+'</p>'
 }).join('')
}
export function editorHtml(paragraphs:string[]):string{
 return paragraphs.map(value=>{const d=richDocument(value);return d?richHtml(d.blocks):legacyHtml([value])}).join('')
}
export function paragraphStorage(root:HTMLElement):string[]{
 const blocks=domBlocks(root);return blocks.length?blocks.map(node=>encodeDocument([node])):[encodeDocument([])]
}
