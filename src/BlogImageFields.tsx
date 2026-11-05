export type BlogImage = {url:string;alt:string}

export function blogImageUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch { return '' }
}

export function BlogImagePreview({image}:{image?:BlogImage}) {
  const url = image && blogImageUrl(image.url)
  return url && image ? <img className="website-blog-image" src={url} alt={image.alt} referrerPolicy="no-referrer"/> : null
}

export function BlogImageFields({label,image,disabled,onChange}:{label:string;image?:BlogImage;disabled:boolean;onChange:(image?:BlogImage)=>void}) {
  return <div className="website-image-fields" role="group" aria-label={label}>
    <h3>{label}</h3>
    {image ? <>
      <label>Image URL<input type="url" required maxLength={2048} placeholder="https://…" value={image.url} disabled={disabled} onChange={e=>onChange({...image,url:e.target.value})}/></label>
      <label>Alternative text<input required maxLength={250} value={image.alt} disabled={disabled} onChange={e=>onChange({...image,alt:e.target.value})}/></label>
      <BlogImagePreview image={image}/>
      <button type="button" className="secondary" disabled={disabled} onClick={()=>onChange(undefined)}>Remove image</button>
    </> : <button type="button" className="secondary" disabled={disabled} onClick={()=>onChange({url:'',alt:''})}>Add image</button>}
  </div>
}
