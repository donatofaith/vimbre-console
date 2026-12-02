import {useEffect,useRef,useState} from 'react'
import {supabase,message} from './api'
import {BlogImageFields,BlogImagePreview,blogImageUrl,type BlogImage} from './BlogImageFields'
import {BlogParagraphEditor,formattedParagraph} from './BlogParagraphEditor'
import {richDocument} from './blog-rich'
import './website-content.css'
import './pages-manager.css'

type Section={heading:string;paragraphs:string[];image?:BlogImage}
const hasContent=(s:Section)=>Boolean(s.heading.trim()||s.image||s.paragraphs.some(p=>{const d=richDocument(p);return d?d.blocks.length>0:Boolean(p.trim())}))
const activeSections=(d:Draft)=>d.faq?.length?d.sections.filter(hasContent):d.sections
type Faq={question:string;answer:string}
type MenuPlacement='standalone'|'parent'|'child'
type Draft={faq?:Faq[];slug:string;title:string;description:string;seoTitle:string;metaDescription:string;canonical:string;robots:string;navigationLabel:string;menuPlacement:MenuPlacement;parentMenu:string;showHeader:boolean;showFooter:boolean;includeInSitemap:boolean;featuredImage?:BlogImage;sections:Section[]}
type RecordPage={id:string;slug:string;draft:Draft;published:Draft|null;status:string;revision:number;first_published_at:string|null}
type PageSummary={id:string;slug:string;title:string;status:string;revision:number;has_changes:boolean}
const reserved=new Set(['app','api','auth','blog','careers','pricing','login','signup','join','forgot','reset-password','faq','how-it-works','integrations','tour','contact','privacy','terms','competition-terms','for-companies','for-founders','for-individuals','cyber-monday','role-guide','handover-share','demo','walkthrough','assets','templates','robots','sitemap','llms','favicon','index','admin'])
const blank=():Draft=>({slug:'',title:'',description:'',seoTitle:'',metaDescription:'',canonical:'',robots:'index,follow',navigationLabel:'',menuPlacement:'standalone',parentMenu:'',showHeader:false,showFooter:false,includeInSitemap:true,faq:[],sections:[{heading:'',paragraphs:['']}]})
const slugify=(text:string)=>text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100)
const problems:{[key:string]:string}={invalid_input:'Complete the page title, description, sections, images and page settings.',slug_exists:'That web address is already being used.',slug_locked:'You cannot change a page URL after its first publication.',conflict:'This page was changed by another editor. Reload it before continuing.',access_denied:'Only the authorised website owner can manage pages.'}
async function pageRequest(action:string,id:string|null=null,revision:number|null=null,data:unknown={}){
 const response=await supabase.rpc('console_pages',{p_action:action,p_id:id,p_revision:revision,p_data:data})
 if(response.error||!response.data?.ok)throw Error(problems[response.data?.code]??(response.data?.code?message(response.data.code):'Could not load the website page.'))
 return response.data.data
}
function validate(draft:Draft){
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)||reserved.has(draft.slug))return 'Choose an unused page URL. System and existing website routes are protected.'
 if(draft.title.trim().length<3)return 'Enter a page title (at least 3 characters).'
 if((!draft.faq?.length||draft.description.trim())&&draft.description.trim().length<20)return 'Add a description of at least 20 characters.'
 if(!draft.sections.length&&!draft.faq?.length)return 'Add at least one content section or FAQ.'
 for(const [index,section] of activeSections(draft).entries()){
  if(section.heading.trim().length<2)return 'Section '+(index+1)+' needs a heading.'
  const content=section.paragraphs.some(paragraph=>{const doc=richDocument(paragraph);return doc?doc.blocks.length>0:Boolean(paragraph.trim())})
  if(!content&&!section.image)return 'Section '+(index+1)+' needs content or an image.'
 }
 for(const image of [draft.featuredImage,...draft.sections.map(s=>s.image)]){
  if(image&&(!blogImageUrl(image.url.trim())||!image.alt.trim()))return 'Every image needs a valid HTTPS address and descriptive alt text.'
 }
 if((draft.faq??[]).length>30||(draft.faq??[]).some(item=>!item.question.trim()||item.question.trim().length>200||!item.answer.trim()||item.answer.trim().length>2000))return 'Complete every FAQ question and answer, or remove the empty entry.'
 if(new Set((draft.faq??[]).map(item=>item.question.trim().toLowerCase())).size!==(draft.faq??[]).length)return 'Each FAQ question must be unique.'
 if(draft.canonical&&draft.canonical!=='https://vimbre.com/'+draft.slug)return 'The canonical address must match the page URL on vimbre.com.'
 if(draft.menuPlacement==='child'&&!draft.parentMenu)return 'Choose the parent menu for this child page.'
 return ''
}
export function PagesManager(){
 const [rows,setRows]=useState<PageSummary[]>([])
 const [selected,setSelected]=useState<RecordPage|null|undefined>(undefined)
 const [search,setSearch]=useState(''),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0)
 const [loading,setLoading]=useState(true),[error,setError]=useState('')
 useEffect(()=>{let active=true;setLoading(true);setError('')
  pageRequest('list',null,null,{search,page}).then(data=>{if(active)setRows(data.rows??[])}).catch(e=>{if(active)setError((e as Error).message)}).finally(()=>{if(active)setLoading(false)})
  return()=>{active=false}
 },[search,page,refresh])
 const close=()=>{setSelected(undefined);setRefresh(x=>x+1)}
 return <section className="website-admin">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Pages</h1><p className="muted">Create and publish website pages without changing the application code.</p></div>
   {selected===undefined&&<button type="button" className="primary" onClick={()=>setSelected(null)}>New page</button>}
  </div>
  {selected!==undefined?<PageEditor key={selected?.id??'new'} entry={selected} pages={rows} close={close}/>:
  <>
   <label className="website-search">Find a page<input type="search" value={search} placeholder="Search published pages and drafts" onChange={e=>{setPage(0);setSearch(e.target.value)}}/></label>
   {error&&<p role="alert" className="error">{error}</p>}
   {loading?<p role="status">Loading pages…</p>:rows.length?<div className="website-list">
    {rows.slice(0,20).map(row=><article className="card" key={row.id}><div><span className="website-state">{row.status==='published'?'Published':row.status==='archived'?'Archived':'Draft'}</span><h2>{row.title}</h2><p className="muted">vimbre.com/{row.slug}</p>{row.has_changes&&<p className="muted">Unpublished edits</p>}</div><button type="button" className="secondary" onClick={()=>void pageRequest('get',row.id).then(setSelected).catch(e=>setError((e as Error).message))}>Edit page</button></article>)}
   </div>:<p>No pages found. Create one to get started.</p>}
   <div className="pagination"><button type="button" className="secondary" disabled={!page} onClick={()=>setPage(x=>x-1)}>Previous</button><span>Page {page+1}</span><button type="button" className="secondary" disabled={rows.length<=20} onClick={()=>setPage(x=>x+1)}>Next</button></div>
  </>}
 </section>
}
function PageEditor({entry,pages,close}:{entry:RecordPage|null;pages:PageSummary[];close:()=>void}){
 const [record,setRecord]=useState(entry),[draft,setDraft]=useState<Draft>(entry?.draft??blank())
 const [saved,setSaved]=useState(JSON.stringify(entry?.draft??blank()))
 const [busy,setBusy]=useState(false),[uploading,setUploading]=useState(false)
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[preview,setPreview]=useState(false)
 const [confirm,setConfirm]=useState<'unpublish'|'archive'|null>(null)
 const pending=useRef(false),dialog=useRef<HTMLDialogElement>(null)
 const dirty=saved!==JSON.stringify(draft),locked=Boolean(record?.first_published_at)
 useEffect(()=>{if(preview)dialog.current?.showModal();else dialog.current?.close()},[preview])
 useEffect(()=>{if(!dirty)return;const stop=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',stop);return()=>window.removeEventListener('beforeunload',stop)},[dirty])
 function edit(data:Partial<Draft>){setDraft(p=>({...p,...data}));setNotice('')}
 function changeSection(i:number,patch:Partial<Section>){edit({sections:draft.sections.map((s,n)=>n===i?{...s,...patch}:s)})}
 function moveSection(i:number,direction:number){const result=[...draft.sections];const next=i+direction;if(next<0||next>=result.length)return;[result[i],result[next]]=[result[next],result[i]];edit({sections:result})}
 const disabled=busy||uploading
 async function action(operation:'save'|'publish'|'unpublish'|'archive'){
  if(disabled||pending.current)return
  if(operation==='save'){const issue=validate(draft);if(issue){setError(issue);return}}
  pending.current=true;setBusy(true);setError('');setNotice('')
  try{
   const payload=operation==='save'?{...draft,title:draft.title.trim(),description:draft.description.trim(),slug:draft.slug.trim(),faq:(draft.faq??[]).map(item=>({question:item.question.trim(),answer:item.answer.trim()})),featuredImage:draft.featuredImage&&{url:blogImageUrl(draft.featuredImage.url),alt:draft.featuredImage.alt.trim()},sections:activeSections(draft).map(s=>({...s,heading:s.heading.trim(),paragraphs:s.paragraphs.map(p=>p.trim()).filter(Boolean),image:s.image&&{url:blogImageUrl(s.image.url),alt:s.image.alt.trim()}}))}:{}
   const response:RecordPage=await pageRequest(operation,record?.id??null,record?.revision??null,payload)
   setRecord(response);setDraft(response.draft);setSaved(JSON.stringify(response.draft))
   setNotice(operation==='save'?'Page draft saved.':operation==='publish'?'Page published and available at https://vimbre.com/'+response.slug:operation==='unpublish'?'Page removed from the public website.':'Page archived.')
   setConfirm(null)
  }catch(e){setError((e as Error).message)}finally{pending.current=false;setBusy(false)}
 }
 return <>
  <div className="website-editor-toolbar"><button type="button" className="secondary" disabled={disabled} onClick={()=>{if(!dirty||window.confirm('Discard changes?'))close()}}>Back to pages</button><span className="website-state">{record?.status==='published'?'Published':record?.status==='archived'?'Archived':'Draft'}{dirty?' · Unsaved changes':''}</span>
  {record?.published&&<a target="_blank" rel="noopener noreferrer" href={'https://vimbre.com/'+record.slug}>Open published page</a>}</div>
  <form className="card website-editor" onSubmit={e=>{e.preventDefault();void action('save')}}>
   <div className="cms-editor-intro"><h2>Page details</h2><p className="muted">The page URL can no longer be changed after the first publication.</p></div>
   <label>Page title<input required maxLength={180} value={draft.title} onChange={e=>edit({title:e.target.value,...(!record&&(!draft.slug||draft.slug===slugify(draft.title))?{slug:slugify(e.target.value)}:{})})}/></label>
   <label>Web address <span className="muted">https://vimbre.com/</span><input required maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" disabled={locked} value={draft.slug} onChange={e=>edit({slug:e.target.value})}/></label>
   <label>Page description <span className="muted">Appears beneath the title. Optional for FAQ-only pages.</span><textarea required={!draft.faq?.length} rows={3} minLength={draft.faq?.length&&!draft.description?0:20} maxLength={500} value={draft.description} onChange={e=>edit({description:e.target.value})}/></label>
   <BlogImageFields label="Featured image" image={draft.featuredImage} disabled={disabled} onUploading={setUploading} onChange={featuredImage=>edit({featuredImage})}/>
   <section className="website-sections"><h2>Page content</h2><p className="muted">For an FAQ-only page, remove the empty content section or leave it blank and add questions below.</p>{draft.sections.map((section,i)=><fieldset key={i} disabled={disabled}><legend>Section {i+1}</legend>
    <label>Heading<input required={!draft.faq?.length||hasContent(section)} maxLength={200} value={section.heading} onChange={e=>changeSection(i,{heading:e.target.value})}/></label>
    <BlogParagraphEditor paragraphs={section.paragraphs} disabled={disabled} onChange={paragraphs=>changeSection(i,{paragraphs})}/>
    <BlogImageFields label={'Section '+(i+1)+' image'} image={section.image} disabled={disabled} onUploading={setUploading} onChange={image=>changeSection(i,{image})}/>
    <div className="cms-section-tools"><button type="button" className="secondary" disabled={i===0} onClick={()=>moveSection(i,-1)}>Move up</button><button type="button" className="secondary" disabled={i===draft.sections.length-1} onClick={()=>moveSection(i,1)}>Move down</button><button type="button" className="secondary" onClick={()=>edit({sections:draft.sections.filter((_,n)=>i!==n)})}>Remove section</button></div>
   </fieldset>)}<button type="button" className="secondary" disabled={disabled||draft.sections.length>=30} onClick={()=>edit({sections:[...draft.sections,{heading:'',paragraphs:['']}]})}>Add section</button></section>
   <details className="cms-settings" open><summary>SEO and page metadata</summary><div className="cms-settings-fields">
    <label>SEO title<input maxLength={180} placeholder={draft.title?draft.title+' | Vimbre':'Page title | Vimbre'} value={draft.seoTitle} onChange={e=>edit({seoTitle:e.target.value})}/></label>
    <label>Meta description<textarea rows={3} maxLength={500} placeholder="Defaults to the page description" value={draft.metaDescription} onChange={e=>edit({metaDescription:e.target.value})}/></label>
    <label>Canonical URL (optional)<input type="url" placeholder={'https://vimbre.com/'+(draft.slug||'page-slug')} value={draft.canonical} onChange={e=>edit({canonical:e.target.value})}/></label>
    <label>Search-engine instructions<select value={draft.robots} onChange={e=>edit({robots:e.target.value})}><option value="index,follow">Index and follow links</option><option value="noindex,follow">Noindex, follow links</option><option value="index,nofollow">Index, nofollow links</option><option value="noindex,nofollow">Noindex, nofollow links</option></select></label>
    <p className="muted">The featured image and alt text are also used for the page’s social preview.</p>
   </div></details>
   <details className="cms-settings" open><summary>FAQ schema</summary><div className="cms-settings-fields">
    <p className="muted">Optional. Questions and answers appear on the published page and generate FAQPage structured data automatically. Add only questions relevant to this page.</p>
    {(draft.faq??[]).map((item,i)=><fieldset key={i} disabled={disabled}><legend>FAQ {i+1}</legend>
     <label>Question<input required maxLength={200} value={item.question} onChange={e=>edit({faq:(draft.faq??[]).map((q,n)=>n===i?{...q,question:e.target.value}:q)})}/></label>
     <label>Answer<textarea required rows={3} maxLength={2000} value={item.answer} onChange={e=>edit({faq:(draft.faq??[]).map((q,n)=>n===i?{...q,answer:e.target.value}:q)})}/></label>
     <button type="button" className="secondary" onClick={()=>edit({faq:(draft.faq??[]).filter((_,n)=>n!==i)})}>Remove FAQ</button>
    </fieldset>)}
    <button type="button" className="secondary" disabled={disabled||(draft.faq??[]).length>=30} onClick={()=>edit({faq:[...(draft.faq??[]),{question:'',answer:''}]})}>Add question</button>
   </div></details>
   <details className="cms-settings" open><summary>Navigation and sitemap</summary><div className="cms-settings-fields">
    <label>Menu placement<select value={draft.menuPlacement??'standalone'} onChange={e=>{const menuPlacement=e.target.value as MenuPlacement;edit({menuPlacement,parentMenu:menuPlacement==='child'?draft.parentMenu:'',showHeader:menuPlacement!=='standalone'})}}><option value="standalone">Standalone page</option><option value="parent">Parent menu item</option><option value="child">Child page</option></select></label>
    {draft.menuPlacement==='child'&&<label>Parent menu<select required value={draft.parentMenu} onChange={e=>edit({parentMenu:e.target.value})}><option value="">Choose a parent</option><option value="templates">Templates</option>{pages.filter(page=>page.id!==record?.id).map(page=><option key={page.id} value={page.slug}>{page.title}</option>)}</select></label>}
    <label>Navigation label<input maxLength={45} placeholder={draft.title||'Page title'} value={draft.navigationLabel} onChange={e=>edit({navigationLabel:e.target.value})}/></label>
    <p className="muted">Parent items appear in the header. Child pages appear inside their selected dropdown. Standalone pages stay out of the header.</p>
    <label className="cms-toggle"><input type="checkbox" checked={draft.showFooter} onChange={e=>edit({showFooter:e.target.checked})}/>Show in footer navigation</label>
    <label className="cms-toggle"><input type="checkbox" checked={draft.includeInSitemap} onChange={e=>edit({includeInSitemap:e.target.checked})}/>Include in XML sitemap</label>
    <p className="muted">Published indexable pages appear automatically in llms.txt. Noindex excludes the page from the sitemap and automatic llms.txt entries.</p>
   </div></details>
   {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="staff-notice" role="status">{notice}</p>}
   <div className="website-editor-actions"><button type="submit" className="primary" disabled={disabled}>{busy?'Saving…':'Save draft'}</button><button type="button" className="secondary" disabled={disabled} onClick={()=>setPreview(true)}>Preview page</button>
    <button type="button" className="primary" disabled={disabled||dirty||!record} onClick={()=>void action('publish')}>{record?.published?'Publish update':'Publish page'}</button>
    {record?.published&&<button type="button" className="secondary" disabled={disabled||dirty} onClick={()=>setConfirm('unpublish')}>Unpublish</button>}
    {record&&record.status!=='archived'&&<button type="button" className="secondary" disabled={disabled||dirty} onClick={()=>setConfirm('archive')}>Archive</button>}
   </div>
   {dirty&&<p className="muted">Save your draft before publishing.</p>}
   {confirm&&<div className="website-confirm"><p>{confirm==='unpublish'?'This page will disappear from the public website, menus and sitemap.':'Archive this page and remove it from the public website?'}</p><button type="button" className="primary" onClick={()=>void action(confirm)}>Confirm</button><button type="button" className="secondary" onClick={()=>setConfirm(null)}>Cancel</button></div>}
  </form>
  <dialog className="website-preview cms-preview" ref={dialog} aria-label="Page preview" onCancel={e=>{e.preventDefault();setPreview(false)}}><button type="button" className="secondary" onClick={()=>setPreview(false)}>Close preview</button><article><h1>{draft.title||'Untitled page'}</h1><p className="muted">{draft.description}</p><BlogImagePreview image={draft.featuredImage}/>{activeSections(draft).map((s,i)=><section key={i}><h2>{s.heading}</h2>{s.paragraphs.map((p,n)=><div key={n} className="blog-rich-preview-paragraph">{formattedParagraph(p)}</div>)}<BlogImagePreview image={s.image}/></section>)}{Boolean(draft.faq?.length)&&<section><h2>Frequently asked questions</h2>{draft.faq?.map((q,i)=><div key={i}><h3>{q.question}</h3><p>{q.answer}</p></div>)}</section>}</article></dialog>
 </>
}
