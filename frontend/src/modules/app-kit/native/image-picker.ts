/**
 * The image-picker API (launchCamera / launchImageLibrary) for the web. Opens
 * the browser's file chooser; on phones `capture` opens the camera directly.
 * Each asset carries the File itself so uploads can append it to FormData.
 */
export type Asset = {
  uri: string
  fileName?: string
  type?: string
  fileSize?: number
  width?: number
  height?: number
  /** The browser File, for FormData uploads. */
  file?: File
}

export type ImagePickerResponse = {
  didCancel?: boolean
  errorCode?: string
  errorMessage?: string
  assets?: Asset[]
}

type Options = {
  mediaType?: 'photo' | 'video' | 'mixed'
  selectionLimit?: number
  quality?: number
  maxWidth?: number
  maxHeight?: number
  includeBase64?: boolean
  saveToPhotos?: boolean
  [k: string]: any
}

function pick(opts: Options = {}, capture: boolean): Promise<ImagePickerResponse> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    const accept =
      opts.mediaType === 'video'
        ? 'video/*'
        : opts.mediaType === 'mixed'
          ? 'image/*,video/*,application/pdf'
          : 'image/*'
    input.accept = opts.accept ?? accept
    if (capture) input.setAttribute('capture', opts.cameraType === 'front' ? 'user' : 'environment')
    if ((opts.selectionLimit ?? 1) !== 1) input.multiple = true
    input.style.display = 'none'
    let settled = false
    const done = (r: ImagePickerResponse) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(r)
    }
    input.addEventListener('change', async () => {
      const files = Array.from(input.files ?? [])
      if (!files.length) return done({ didCancel: true })
      const assets = await Promise.all(
        files.map(
          (file) =>
            new Promise<Asset>((res) => {
              const uri = URL.createObjectURL(file)
              const base: Asset = {
                uri,
                fileName: file.name,
                type: file.type || 'image/jpeg',
                fileSize: file.size,
                file,
              }
              if (!file.type.startsWith('image/')) return res(base)
              const img = new Image()
              img.onload = () =>
                res({ ...base, width: img.naturalWidth, height: img.naturalHeight })
              img.onerror = () => res(base)
              img.src = uri
            })
        )
      )
      done({ assets })
    })
    // Closing the chooser without a file: browsers fire "cancel" (or nothing).
    input.addEventListener('cancel', () => done({ didCancel: true }))
    document.body.appendChild(input)
    input.click()
  })
}

export function launchCamera(
  options?: Options,
  callback?: (r: ImagePickerResponse) => void
) {
  const p = pick(options, true)
  if (callback) p.then(callback)
  return p
}

export function launchImageLibrary(
  options?: Options,
  callback?: (r: ImagePickerResponse) => void
) {
  const p = pick(options, false)
  if (callback) p.then(callback)
  return p
}
