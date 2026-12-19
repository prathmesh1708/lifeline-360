import { useContent } from '@/context/SiteDataContext'
import { motionComponent } from './motionComponent'
import { revealVariant } from './variants'

/**
 * A single child of <StaggerGroup>. Inherits the parent's animation state, so
 * it needs no viewport config of its own.
 */
export default function StaggerItem({
  as = 'div',
  variant = 'up',
  className,
  children,
  ...rest
}) {
  const Component = motionComponent(as)
  const entrance = useContent()('web.anim.entrance')

  return (
    <Component
      className={className}
      variants={revealVariant(entrance, variant)}
      {...rest}
    >
      {children}
    </Component>
  )
}
