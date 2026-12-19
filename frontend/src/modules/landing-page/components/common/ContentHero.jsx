import { useContent } from '@/context/SiteDataContext'
import PageHero from './PageHero'

/**
 * The top of an inner page, edited in the admin panel: `<name>.hero.eyebrow`,
 * `.title`, `.text` and, unless `visual` is given, `.photo`. `photoPosition`
 * frames the built-in photo; an uploaded one is centred.
 */
export default function ContentHero({ name, photoPosition, visual, ...props }) {
  const c = useContent()
  const photo = visual ? '' : c(`${name}.hero.photo`)

  return (
    <PageHero
      eyebrow={c(`${name}.hero.eyebrow`)}
      title={c(`${name}.hero.title`)}
      description={c(`${name}.hero.text`)}
      image={photo}
      imageAlt={c(`${name}.hero.photoAlt`)}
      imagePosition={photo?.startsWith('builtin:') ? photoPosition : undefined}
      visual={visual}
      {...props}
    />
  )
}
