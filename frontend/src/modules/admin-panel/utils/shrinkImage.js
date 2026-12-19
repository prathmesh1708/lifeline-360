const MAX_SIDE = 1600
const SMALL_ENOUGH = 250 * 1024

/** GIFs and animated WebPs lose their movement when redrawn, so they are sent as they are. */
async function isAnimated(file) {
  if (file.type === 'image/gif') return true
  if (file.type !== 'image/webp') return false
  const head = new Uint8Array(await file.slice(0, 21).arrayBuffer())
  // Extended WebP header ("VP8X"); bit 2 of its flags means animation.
  return String.fromCharCode(...head.slice(12, 16)) === 'VP8X' && Boolean(head[20] & 0x02)
}

/**
 * A photo straight from a phone is 3–8 MB. Redraws it at most 1600 px on its
 * long side as WebP, so it uploads quickly and loads quickly for customers.
 */
export async function shrinkImage(file) {
  if (!file.type.startsWith('image/') || (await isAnimated(file))) return file
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null)
  if (!bitmap) return file
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.size <= SMALL_ENOUGH) return file
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))
  // A browser that can't write WebP hands back a PNG, which may be bigger than the original.
  if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' })
}
