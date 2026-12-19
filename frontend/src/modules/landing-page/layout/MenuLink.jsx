import { NavLink } from 'react-router-dom'
import SmartLink from '@/components/ui/SmartLink'

/** The menu item that opens the services panel: whichever one leads to /services. */
export const isServicesMenu = (item) => item.link === '/services'

/**
 * One link of the site menu. Pages of this site mark themselves as the current
 * page; `className` may be a function of { isActive }, as with NavLink.
 */
export default function MenuLink({ link, className, ...rest }) {
  if (link.startsWith('/') && !link.includes('#'))
    return <NavLink to={link} className={className} {...rest} />
  return (
    <SmartLink
      link={link}
      className={
        typeof className === 'function' ? className({ isActive: false }) : className
      }
      {...rest}
    />
  )
}
