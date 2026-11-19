import {useEffect,useRef,useState} from 'react'
import {supabase} from './api'
import {BlogParagraphEditor,formattedParagraph} from './BlogParagraphEditor'
import {BlogImageFields,BlogImagePreview,blogImageUrl,type BlogImage} from './BlogImageFields'
import {richDocument,encodeDocument} from './blog-rich'
import './website-content.css'
import './website-pages.css'

type Section={heading:string;paragraphs:string[];image?:BlogImage}
type Page={slug:string;title:string;description:string;sections:Section[];featuredImage?:BlogImage;seoTitle:string;metaDescription:string;canonical:string;robots:'index,follow'|'index,nofollow'|'noindex,follow'|'noindex,nofollow';showHeader:boolean;showFooter:boolean;includeInSitemap:boolean;navigationLabel:string}
type Entry={id:string;slug:string;status:string;revision:number;draft:Page;published:Page|null;first_published_at:string|null}
type Listing={id:string;slug:string;title:string;status:string;revision:number;updated_at:string;has_changes:boolean}
const blank=():Page=>({slug:'',title:'',description:'',sections:[{heading:'',paragraphs:['']}],seoTitle:'',metaDescription:'',canonical:'',robots:'index,follow',showHeader:false,showFooter:false,includeInSitemap:true,navigationLabel:''})
const slugify=(x:string)=>x.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100)
const messages:Record<string,string>={invalid_input:'Review the page content, images and SEO settings.',slug_exists:'This web address is already in use.',slug_locked:'Published pages cannot change their URL.',conflict:'This page changed elsewhere. Reopen it before saving.',access_denied:'Only an authorised owner can manage pages.',not_found:'This page is no longer available.'}
async function request(action:string,id:string|null=null,revision:number|null=null,data:unknown={}):Promise<any>{
 const r=await supabase.rpc('console_pages',{p_action:action,p_id:id,p_revision:revision,p_data:data})
 if(r.error||!r.data?.ok)throw Error(messages[r.data?.code]||(r.error?.message??'The page request failed.'))
 return r.data.data
}
function validate(page:Page):string{
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page.slug))return 'Use a simple page URL, such as team-culture.'
 if(page.title.trim().length<3)return 'Add a page title.'
 if(page.description.trim().length<20)return 'Add a description of at least 20 characters.'
 if(!page.sections.length||page.sections.some(s=>s.heading.trim().length<2||(!s.paragraphs.some(p=>{const d=richDocument(p);return d?d.blocks.length>0:Boolean(p.trim())})&&!s.image)))return 'Each section needs a heading and text or an image.'
 const images=[page.featuredImage,...page.sections.map(s=>s.image)].filter(Boolean) as BlogImage[]
 if(images.some(i=>!blogImageUrl(i.url)||!i.alt.trim()))return 'Each image needs a valid HTTPS URL and alternative text.'
 if(page.canonical&&page.canonical!=='https://vimbre.com/'+page.slug)return 'For now, the canonical URL must match this page’s own Vimbre URL.'
 return ''
}
export function PagesManager(){
 const [rows,setRows]=useState<Listing[]>([]),[selected,setSelected]=useState<Entry|null|undefined>(undefined),[search,setSearch]=useState(''),[page,setPage]=useState(0),[reload,setReload]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState('')
 useEffect(()=>{let active=true;setLoading(true);setError('')
  void request('list',null,null,{search,page}).then(data=>{if(active)setRows(data.rows??[])}).catch(err=>{if(active)setError((err as Error).message)}).finally(()=>{if(active)setLoading(false)})
  return()=>{active=false}
 },[search,page,reload])
 const close=()=>{setSelected(undefined);setReload(x=>x+1)}
 return <section className="website-admin cms-admin">
  <div className="page-heading"><div><h1 id="page-title" tabIndex={-1}>Pages</h1><p className="muted">Create, publish and organise website pages without changing application code.</p></div>
  {selected===undefined&&<button type="button" className="primary" onClick={()=>setSelected(null)}>New page</button>}</div>
  {selected!==undefined?<PageEditor key={selected?.id??'new'} entry={selected} close={close}/>:
   <><label className="website-search">Find a page<input type="search" placeholder="Search page titles" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label>
   {error&&<p role="alert" className="error">{error}</p>}
   {loading?<p role="status">Loading pages…</p>:rows.length?<div className="website-list">{rows.slice(0,20).map(row=><article className="card" key={row.id}><div><span className="website-state">{row.status}</span><h2>{row.title}</h2><p className="muted">/{row.slug}{row.has_changes?' · Unpublished changes':''}</p></div><button type="button" className="secondary" onClick={()=>{setError('');void request('get',row.id).then(setSelected).catch(e=>setError((e as Error).message))}}>Edit page</button></article>)}</div>:<p>No pages found. Use New page to create the first one.</p>}
   <div className="pagination"><button type="button" className="secondary" disabled={!page} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page+1}</span><button type="button" className="secondary" disabled={rows.length<=20} onClick={()=>setPage(n=>n+1)}>Next</button></div></>}
 </section>
}
function PageEditor({entry,close}:{entry:Entry|null;close:()=>void}){
 const [record,setRecord]=useState(entry),[draft,setDraft]=useState<Page>(entry?.draft??blank()),[snapshot,setSnapshot]=useState(JSON.stringify(entry?.draft??blank())),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[preview,setPreview]=useState(false),[confirm,setConfirm]=useState<'unpublish'|'archive'|null>(null)
 const submitting=useRef(false),dialog=useRef<HTMLDialogElement>(null)
 const dirty=JSON.stringify(draft)!==snapshot
 useEffect(()=>{if(preview)dialog.current?.showModal();else dialog.current?.close()},[preview])
 useEffect(()=>{if(!dirty)return;const block=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',block);return()=>window.removeEventListener('beforeunload',block)},[dirty])
 function change(values:Partial<Page>){setDraft(d=>({...d,...values}));setNotice('')}
 async function action(operation:'save'|'publish'|'unpublish'|'archive'){
  if(submitting.current||busy||uploading)return
  if(operation==='save'){const fault=validate(draft);if(fault){setError(fault);return}}
  submitting.current=true;setBusy(true);setError('')
  try{
   const data=operation==='save'?{
    ...draft,title:draft.title.trim(),slug:draft.slug.trim(),description:draft.description.trim(),
    seoTitle:draft.seoTitle.trim(),metaDescription:draft.metaDescription.trim(),
    canonical:draft.canonical.trim(),navigationLabel:draft.navigationLabel.trim(),
    featuredImage:draft.featuredImage?{url:blogImageUrl(draft.featuredImage.url),alt:draft.featuredImage.alt.trim()}:undefined,
    sections:draft.sections.map(s=>({...s,heading:s.heading.trim(),paragraphs:s.paragraphs.map(p=>p.trim()).filter(Boolean).length?s.paragraphs.map(p=>p.trim()).filter(Boolean):s.image?[encodeDocument([])]:[],image:s.image?{url:blogImageUrl(s.image.url),alt:s.image.alt.trim()}:undefined}))
   }:{}
   const next=await request(operation,record?.id??null,record?.revision??null,data) as Entry
   setRecord(next);setDraft(next.draft);setSnapshot(JSON.stringify(next.draft))
   setNotice(operation==='save'?'Draft saved.':operation==='publish'?'Page published. Check the live website link.':operation==='unpublish'?'Page unpublished.':'Page archived.')
   setConfirm(null)
  }catch(e){setError((e as Error).message)}
  finally{submitting.current=false;setBusy(false)}
 }
 const disabled=busy||uploading
 return <><div className="website-editor-toolbar"><button className="secondary" type="button" onClick={()=>{if(!dirty||window.confirm('Discard unsaved changes?'))close()}}>Back to pages</button><span className="website-state">{record?.status??'Draft'}{dirty?' · Unsaved changes':''}</span>{record?.published&&<a target="_blank" rel="noopener noreferrer" href={'https://vimbre.com/'+record.slug}>View live page</a>}</div>
 <form className="card website-editor" onSubmit={e=>{e.preventDefault();void action('save')}}>
  <div className="cms-page-settings-title"><h2>Page information</h2><p className="muted">These settings determine the URL and visible content.</p></div>
  <label>Page title<input required maxLength={180} disabled={disabled} value={draft.title} onChange={e=>change({title:e.target.value,...(!record&&(!draft.slug||draft.slug===slugify(draft.title))?{slug:slugify(e.target.value)}:{})})}/></label>
  <label>Page URL <span className="muted">https://vimbre.com/</span><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} disabled={disabled||Boolean(record?.first_published_at)} value={draft.slug} onChange={e=>change({slug:e.target.value})}/></label>
  <label>Page introduction<textarea required rows={3} maxLength={500} value={draft.description} disabled={disabled} onChange={e=>change({description:e.target.value})}/></label>
  <BlogImageFields label="Featured image" image={draft.featuredImage} disabled={disabled} onUploading={setUploading} onChange={featuredImage=>change({featuredImage})}/>
  <div className="website-sections"><h2>Page content</h2>{draft.sections.map((section,i)=><fieldset key={i} disabled={disabled}><legend>Section {i+1}</legend>
    <label>Section heading<input required maxLength={200} value={section.heading} onChange={e=>change({sections:draft.sections.map((s,j)=>j===i?{...s,heading:e.target.value}:s)})}/></label>
    <BlogParagraphEditor paragraphs={section.paragraphs} disabled={disabled} onChange={paragraphs=>change({sections:draft.sections.map((s,j)=>j===i?{...s,paragraphs}:s)})}/>
    <BlogImageFields label={'Section '+(i+1)+' image'} image={section.image} disabled={disabled} onUploading={setUploading} onChange={image=>change({sections:draft.sections.map((s,j)=>j===i?{...s,image}:s)})}/>
    <div className="cms-section-actions"><button className="secondary" type="button" disabled={i===0} onClick={()=>change({sections:draft.sections.map((s,j)=>j===i-1?draft.sections[i]:j===i?draft.sections[i-1]:s)})}>Move up</button>
     <button className="secondary" type="button" disabled={i===draft.sections.length-1} onClick={()=>change({sections:draft.sections.map((s,j)=>j===i?draft.sections[i+1]:j===i+1?draft.sections[i]:s)})}>Move down</button>
     {draft.sections.length>1&&<button className="secondary" type="button" onClick={()=>change({sections:draft.sections.filter((_,j)=>j!==i)})}>Remove section</button>}</div>
   </fieldset>)}<button className="secondary" type="button" disabled={disabled||draft.sections.length>=30} onClick={()=>change({sections:[...draft.sections,{heading:'',paragraphs:['']}]})}>Add section</button></div>
  <fieldset className="cms-page-options"><legend>SEO & metadata</legend>
   <label>SEO title<input maxLength={180} value={draft.seoTitle} disabled={disabled} placeholder={draft.title+' | Vimbre'} onChange={e=>change({seoTitle:e.target.value})}/></label>
   <label>Meta description<textarea rows={2} maxLength={500} value={draft.metaDescription} disabled={disabled} placeholder={draft.description} onChange={e=>change({metaDescription:e.target.value})}/></label>
   <label>Canonical URL (optional)<input type="url" value={draft.canonical} disabled={disabled} placeholder={'https://vimbre.com/'+draft.slug} onChange={e=>change({canonical:e.target.value})}/></label>
   <label>Search engine instructions<select value={draft.robots} disabled={disabled} onChange={e=>change({robots:e.target.value as Page['robots']})}>
    <option value="index,follow">Index and follow</option><option value="noindex,follow">Noindex, follow</option><option value="index,nofollow">Index, nofollow</option><option value="noindex,nofollow">Noindex, nofollow</option>
   </select></label>
  </fieldset>
  <fieldset className="cms-page-options"><legend>Navigation & sitemap</legend>
   <label>Navigation label<input maxLength={45} value={draft.navigationLabel} disabled={disabled} placeholder={draft.title} onChange={e=>change({navigationLabel:e.target.value})}/></label>
   <label className="cms-checkbox"><input type="checkbox" checked={draft.showHeader} disabled={disabled} onChange={e=>change({showHeader:e.target.checked})}/> Include in website header</label>
   <label className="cms-checkbox"><input type="checkbox" checked={draft.showFooter} disabled={disabled} onChange={e=>change({showFooter:e.target.checked})}/> Include in website footer</label>
   <label className="cms-checkbox"><input type="checkbox" checked={draft.includeInSitemap} disabled={disabled} onChange={e=>change({includeInSitemap:e.target.checked})}/> Include in XML sitemap</label>
   <p className="muted">Unpublished pages never appear in navigation or the sitemap. Noindex prevents indexing even if a page is in the sitemap.</p>
  </fieldset>
  {error&&<p role="alert" className="error">{error}</p>}
  {notice&&<p role="status" className="staff-notice">{notice}</p>}
  <div className="website-editor-actions"><button className="primary" type="submit" disabled={disabled}>{busy?'Saving…':'Save draft'}</button><button className="secondary" type="button" disabled={disabled} onClick={()=>setPreview(true)}>Preview page</button>
   <button className="primary" type="button" disabled={disabled||dirty||!record} onClick={()=>void action('publish')}>{record?.published?'Publish changes':'Publish page'}</button>
   {record?.published&&<button className="secondary" type="button" disabled={disabled||dirty} onClick={()=>setConfirm('unpublish')}>Unpublish</button>}
   {record&&record.status!=='archived'&&<button className="secondary" type="button" disabled={disabled||dirty} onClick={()=>setConfirm('archive')}>Archive</button>}
  </div>
  {dirty&&<p className="muted">Save draft before publishing.</p>}
  {confirm&&<div className="website-confirm"><p>{confirm==='archive'?'Archive this page? It will be removed from the public website.':'Unpublish this page? Its web address will stop serving it.'}</p><button type="button" className="primary" onClick={()=>void action(confirm)}>Confirm</button><button type="button" className="secondary" onClick={()=>setConfirm(null)}>Cancel</button></div>}
 </form>
 <dialog className="website-preview" ref={dialog} onCancel={e=>{e.preventDefault();setPreview(false)}} aria-labelledby="cms-preview-title"><button className="secondary" onClick={()=>setPreview(false)}>Close preview</button><article><h1 id="cms-preview-title">{draft.title||'Untitled page'}</h1><p>{draft.description}</p><BlogImagePreview image={draft.featuredImage}/>{draft.sections.map((s,i)=><section key={i}><h2>{s.heading}</h2>{s.paragraphs.map((p,j)=><div key={j} className="blog-rich-preview-paragraph">{formattedParagraph(p)}</div>)}<BlogImagePreview image={s.image}/></section>)}</article></dialog>
 </>
}
