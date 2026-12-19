import { Link } from 'react-router-dom'
import { isOutside } from '@/lib/links'

/**
 * A link from the admin panel, whatever kind it is. Other websites open in a
 * new tab; "#section" stays a plain anchor, so it scrolls on every click.
 * Without a link the content is shown as plain text.
 */
export default function SmartLink({ link, children, ...rest }) {
  if (!link) return <span {...rest}>{children}</span>
  if (link.startsWith('#'))
    return (
      <a href={link} {...rest}>
        {children}
      </a>
    )
  if (!isOutside(link))
    return (
      <Link to={link} {...rest}>
        {children}
      </Link>
    )
  const newTab = /^https?:/i.test(link)
  return (
    <a
      href={link}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noopener noreferrer' : undefined}
      {...rest}
    >
      {children}
    </a>
  )
}
