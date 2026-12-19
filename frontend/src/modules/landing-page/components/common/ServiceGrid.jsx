import StaggerGroup from '@/components/motion/StaggerGroup'
import StaggerItem from '@/components/motion/StaggerItem'
import { useServices } from '@/context/SiteDataContext'
import { cn } from '@/lib/cn'
import ServiceCard from './ServiceCard'

/**
 * Seven tiles (six services + membership), the first and last one wide so every
 * row is full whatever order the admin puts them in:
 *   lg (3 columns): first (2) + one | three | one + last (2)
 *   sm (2 columns): first (2) | then pairs
 */
const FIRST = { span: 'sm:col-span-2', wide: 'sm' }
const LAST = { span: 'lg:col-span-2', wide: 'lg' }

export default function ServiceGrid({ className }) {
  const services = useServices()

  return (
    <StaggerGroup
      className={cn('grid gap-6 sm:grid-cols-2 lg:grid-cols-3', className)}
      stagger={0.07}
    >
      {services.map((service, index) => {
        const placement =
          index === 0 ? FIRST : index === services.length - 1 ? LAST : null

        return (
          <StaggerItem
            key={service.slug}
            variant="rise"
            className={cn('h-full', placement?.span)}
          >
            <ServiceCard service={service} wide={placement?.wide} />
          </StaggerItem>
        )
      })}
    </StaggerGroup>
  )
}
