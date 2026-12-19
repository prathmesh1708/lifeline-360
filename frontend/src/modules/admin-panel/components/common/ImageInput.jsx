import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { cn } from '@/lib/cn'
import { pictureUrl } from '@/lib/pictures'
import { shrinkImage } from '../../utils/shrinkImage'
import MediaLibrary from './MediaLibrary'
import { Btn } from './ui'

/**
 * Picture field: uploads straight away and returns the stored picture's address.
 * `library` offers earlier uploads (and `app`'s own photos); `original` is the
 * picture shipped with the app, put back by “Use original”.
 */
export default function ImageInput({ value, onChange, error, upload, label = 'Image', hint = 'PNG, JPG, WebP or GIF. Large photos are made smaller for you.', library = false, app, original, contain = false, disabled = false }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setUploadError('')
    try {
      const res = await upload(await shrinkImage(file))
      onChange(res.data.url)
    } catch (err) {
      setUploadError(err.fieldErrors?.file || err.message)
    } finally {
      setBusy(false)
    }
  }
  const src = pictureUrl(value)
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-ink-700">{label}</p>
      <div className="flex items-center gap-3">
        <div className="flex h-20 w-36 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
          {src ? <img src={src} alt="" className={cn('h-full w-full', contain ? 'object-contain p-1' : 'object-cover')} /> : <ImagePlus className="text-ink-300" />}
        </div>
        <div>
          {disabled ? null : (
            <div className="flex flex-wrap gap-2">
              <Btn variant="secondary" loading={busy} onClick={() => input.current?.click()}>{value ? 'Replace' : 'Upload'}</Btn>
              {library ? <Btn variant="secondary" onClick={() => setPicking(true)}>Choose existing</Btn> : null}
              {original && value !== original ? <Btn variant="ghost" onClick={() => onChange(original)}>Use original</Btn> : null}
              {value && !original ? <Btn variant="ghost" onClick={() => onChange('')}>Remove</Btn> : null}
            </div>
          )}
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={pick} />
          <p className="mt-1 text-xs text-ink-500">{hint}</p>
        </div>
      </div>
      {uploadError || error ? <p className="mt-1 text-xs text-danger">{uploadError || error}</p> : null}
      {library ? <MediaLibrary open={picking} onClose={() => setPicking(false)} onPick={onChange} app={app} /> : null}
    </div>
  )
}
