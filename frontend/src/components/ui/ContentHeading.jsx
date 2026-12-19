import { useContent } from '@/context/SiteDataContext'
import SectionHeading from './SectionHeading'

/** A section heading edited in the admin panel: `<name>.eyebrow`, `.title` and `.text`. */
export default function ContentHeading({ name, ...props }) {
  const c = useContent()
  return (
    <SectionHeading
      eyebrow={c(`${name}.eyebrow`)}
      title={c(`${name}.title`)}
      description={c(`${name}.text`)}
      {...props}
    />
  )
}
