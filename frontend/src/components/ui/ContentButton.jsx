import { useContent } from '@/context/SiteDataContext'
import { isOutside } from '@/lib/links'
import Button from './Button'

/**
 * A button whose text and link are edited in the admin panel (`<name>` and
 * `<name>Link`). Nothing is shown when either is empty.
 */
export default function ContentButton({ name, ...props }) {
  const c = useContent()
  const label = c(name)
  const link = c(`${name}Link`)
  if (!label || !link) return null
  return (
    <Button {...(isOutside(link) ? { href: link } : { to: link })} {...props}>
      {label}
    </Button>
  )
}
