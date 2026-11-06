import {useState} from 'react'
import {message, supabase} from './api'

const formats = ['image/jpeg', 'image/png', 'image/webp']
const uploadErrors: Record<string, string> = {
  unsupported_file: 'Choose a JPG, PNG or WebP image.',
  file_too_large: 'Choose an image that is 5 MB or smaller.',
  sign_in_required: 'Sign in again to upload an image.',
  unavailable: 'The image could not be uploaded. Try again.',
}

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

export function BlogImageFields({label,image,disabled,onChange,onUploading}:{label:string;image?:BlogImage;disabled:boolean;onChange:(image?:BlogImage)=>void;onUploading:(uploading:boolean)=>void}) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  async function upload(file: File) {
    setError('')
    if (!formats.includes(file.type)) { setError(uploadErrors.unsupported_file); return }
    if (file.size > 5 * 1024 * 1024) { setError(uploadErrors.file_too_large); return }
    setUploading(true)
    onUploading(true)
    try {
      const {data, error: failure} = await supabase.functions.invoke('console-blog-image', {
        body: file, headers: {'Content-Type': file.type},
      })
      if (failure) {
        const result = failure.context instanceof Response ? await failure.context.json().catch(() => null) : null
        setError(result?.code ? uploadErrors[result.code] ?? message(result.code) : uploadErrors.unavailable)
        return
      }
      const url = blogImageUrl(data?.url ?? '')
      if (!url) { setError(uploadErrors.unavailable); return }
      onChange({url, alt: image?.alt ?? ''})
    } catch {
      setError(uploadErrors.unavailable)
    } finally {
      setUploading(false)
      onUploading(false)
    }
  }

  return <div className="website-image-fields" role="group" aria-label={label}>
    <h3>{label}</h3>
    <label>Upload image<input type="file" accept={formats.join(',')} disabled={disabled} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void upload(file)
    }}/></label>
    <p className="muted">JPG, PNG or WebP, up to 5 MB. Anyone with the uploaded image link can view it.</p>
    {uploading && <p role="status">Uploading image…</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {image ? <>
      <label>Image URL<input type="url" required maxLength={2048} placeholder="https://…" value={image.url} disabled={disabled} onChange={e=>onChange({...image,url:e.target.value})}/></label>
      <label>Alternative text<input required maxLength={250} value={image.alt} disabled={disabled} onChange={e=>onChange({...image,alt:e.target.value})}/></label>
      <BlogImagePreview image={image}/>
      <button type="button" className="secondary" disabled={disabled} onClick={()=>onChange(undefined)}>Remove image</button>
    </> : <button type="button" className="secondary" disabled={disabled} onClick={()=>onChange({url:'',alt:''})}>Use an image URL</button>}
  </div>
}
