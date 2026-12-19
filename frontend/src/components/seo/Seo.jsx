import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useContent, useSiteConfig } from '@/context/SiteDataContext'
import { pictureUrl } from '@/lib/pictures'

/**
 * Per-page document metadata, so every page gets its own title and
 * description.
 *
 * Implemented imperatively rather than with React 19's metadata hoisting,
 * because index.html carries a static <title> as the pre-hydration/no-JS
 * fallback — a hoisted <title> would be *appended* after it and browsers honour
 * whichever comes first, so per-page titles would silently never apply.
 * Setting document.title directly is unambiguous.
 *
 * @param {Object} props
 * @param {string} [props.page]         - a page listed in Admin → Web settings →
 *        Search & sharing, which then supplies the title and description
 * @param {string} [props.title]        - page title, brand suffix added automatically
 * @param {string} [props.description]
 * @param {boolean} [props.noIndex=false]
 */
export default function Seo({ page, title: ownTitle, description, noIndex = false }) {
  const { pathname } = useLocation()
  const { name, url: siteUrl, description: siteDescription } = useSiteConfig()
  const c = useContent()
  const entry = page ? c('web.seo.pages').find((item) => item.id === page) : null
  const title = entry?.title || ownTitle
  const desc = entry?.text || description || siteDescription
  const picture = pictureUrl(c('web.seo.image'))

  useEffect(() => {
    // The home page's title is used as it is; other pages get the brand added.
    const fullTitle = !title ? name : page === 'home' ? title : `${title} — ${name}`
    const url = `${siteUrl}${pathname}`

    document.title = fullTitle

    upsertMeta({ name: 'description' }, desc)
    upsertMeta({ property: 'og:title' }, fullTitle)
    upsertMeta({ property: 'og:description' }, desc)
    upsertMeta({ property: 'og:url' }, url)
    upsertMeta({ property: 'og:type' }, 'website')
    upsertMeta({ property: 'og:site_name' }, name)
    upsertMeta({ name: 'twitter:card' }, 'summary_large_image')
    upsertMeta({ name: 'twitter:title' }, fullTitle)
    upsertMeta({ name: 'twitter:description' }, desc)
    upsertMeta({ name: 'robots' }, noIndex ? 'noindex, nofollow' : 'index, follow')

    // Sharing services need the picture's full address.
    const shared = picture ? new URL(picture, window.location.origin).href : ''
    upsertMeta({ property: 'og:image' }, shared)
    upsertMeta({ name: 'twitter:image' }, shared)

    upsertLink('canonical', url)
  }, [page, title, desc, name, siteUrl, picture, noIndex, pathname])

  return null
}

/**
 * Creates or updates a <meta> tag identified by its name/property attribute;
 * empty content removes it.
 * @param {{name?: string, property?: string}} identifier
 * @param {string} content
 */
function upsertMeta(identifier, content) {
  const [attr, value] = Object.entries(identifier)[0]
  const selector = `meta[${attr}="${value}"]`

  let element = document.head.querySelector(selector)
  if (!content) {
    element?.remove()
    return
  }
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attr, value)
    document.head.appendChild(element)
  }

  element.setAttribute('content', content)
}

/** Creates or updates a <link rel="..."> tag. */
function upsertLink(rel, href) {
  let element = document.head.querySelector(`link[rel="${rel}"]`)
  if (!element) {
    element = document.createElement('link')
    element.setAttribute('rel', rel)
    document.head.appendChild(element)
  }

  element.setAttribute('href', href)
}
