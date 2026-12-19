import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import Logo from '@/components/brand/Logo'
import ContentButton from '@/components/ui/ContentButton'
import Icon from '@/components/ui/Icon'
import { EASE_OUT } from '@/components/motion/variants'
import { useContent, useServices, useSiteConfig } from '@/context/SiteDataContext'
import { useDialog } from '@/hooks/useDialog'
import { cn } from '@/lib/cn'
import { TONES } from '../data/services'
import MenuLink, { isServicesMenu } from './MenuLink'

/**
 * Slide-in navigation for phones and tablets.
 *
 * Escape closes it, Tab stays inside while it's open and focus returns to the
 * menu button afterwards. Services expand in place as an accordion so every
 * service is one tap from the menu.
 */
export default function MobileNav({ open, onClose }) {
  const c = useContent()
  const services = useServices()
  const siteConfig = useSiteConfig()
  const menu = c('web.menu.items')
  const [servicesOpen, setServicesOpen] = useState(false)
  const panelRef = useRef(null)
  const closeButtonRef = useRef(null)
  const prefersReducedMotion = useReducedMotion()

  useDialog({ open, onClose, panelRef, initialFocusRef: closeButtonRef })

  useEffect(() => {
    if (!open) setServicesOpen(false)
  }, [open])

  const linkClasses = ({ isActive }) =>
    cn(
      'flex items-center justify-between rounded-2xl px-4 py-3.5 font-display text-[1.0625rem] font-bold transition-colors',
      isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-900 hover:bg-ink-50'
    )

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-60 lg:hidden">
          <motion.button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 h-full w-full cursor-default bg-ink-950/50 backdrop-blur-sm"
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Site menu"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.36, ease: EASE_OUT }}
            className="absolute inset-y-0 right-0 flex w-[min(24rem,90vw)] flex-col bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
              <Logo onClick={onClose} />
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Close menu"
                className="flex h-10 w-10 items-center justify-center rounded-full text-ink-600 transition-colors hover:bg-ink-100"
              >
                <Icon name="close" size={22} />
              </button>
            </div>

            <nav aria-label="Mobile" className="flex-1 overflow-y-auto px-3 py-4">
              <ul className="flex flex-col gap-1">
                {menu.map((item) =>
                  isServicesMenu(item) ? (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-expanded={servicesOpen}
                        onClick={() => setServicesOpen((value) => !value)}
                        className="flex w-full items-center justify-between rounded-2xl px-4 py-3.5 font-display text-[1.0625rem] font-bold text-ink-900 transition-colors hover:bg-ink-50"
                      >
                        {item.label}
                        <motion.span
                          animate={{ rotate: servicesOpen ? 180 : 0 }}
                          transition={{ duration: 0.2 }}
                          className="flex text-ink-400"
                        >
                          <Icon name="chevronDown" size={18} />
                        </motion.span>
                      </button>

                      <motion.div
                        initial={false}
                        animate={{
                          height: servicesOpen ? 'auto' : 0,
                          opacity: servicesOpen ? 1 : 0,
                        }}
                        transition={{
                          duration: prefersReducedMotion ? 0 : 0.3,
                          ease: EASE_OUT,
                        }}
                        className="overflow-hidden"
                      >
                        <ul className="flex flex-col gap-0.5 px-2 pt-1 pb-2">
                          {services.map((service) => (
                            <li key={service.slug}>
                              <Link
                                to={service.to}
                                onClick={onClose}
                                tabIndex={servicesOpen ? 0 : -1}
                                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.9375rem] font-medium text-ink-700 transition-colors hover:bg-ink-50"
                              >
                                <span
                                  className={cn(
                                    'flex h-8 w-8 items-center justify-center rounded-lg ring-1 ring-inset',
                                    TONES[service.tone].chip
                                  )}
                                >
                                  <Icon name={service.icon} size={16} />
                                </span>
                                {service.title}
                              </Link>
                            </li>
                          ))}
                          <li>
                            <Link
                              to="/services"
                              onClick={onClose}
                              tabIndex={servicesOpen ? 0 : -1}
                              className="flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-brand-700"
                            >
                              View all services
                              <Icon name="arrowRight" size={15} />
                            </Link>
                          </li>
                        </ul>
                      </motion.div>
                    </li>
                  ) : (
                    <li key={item.id}>
                      <MenuLink
                        link={item.link}
                        onClick={onClose}
                        className={linkClasses}
                      >
                        {item.label}
                        <Icon name="chevronRight" size={18} className="text-ink-300" />
                      </MenuLink>
                    </li>
                  )
                )}
                {menu.some((item) => item.link === '/faqs') ? null : (
                  <li>
                    <MenuLink link="/faqs" onClick={onClose} className={linkClasses}>
                      FAQs
                      <Icon name="chevronRight" size={18} className="text-ink-300" />
                    </MenuLink>
                  </li>
                )}
              </ul>
            </nav>

            <div className="flex flex-col gap-3 border-t border-ink-100 bg-ink-50 px-5 py-5">
              <ContentButton
                name="web.menu.ambulance"
                variant="emergency"
                icon="ambulance"
                iconPosition="left"
                fullWidth
                onClick={onClose}
              />
              <ContentButton
                name="web.menu.app"
                variant="outline"
                fullWidth
                onClick={onClose}
              />
              <ContentButton
                name="web.menu.login"
                variant="ghost"
                fullWidth
                onClick={onClose}
              />
              <div className="mt-1 flex flex-col gap-1.5 text-sm text-ink-600">
                <a
                  href={siteConfig.contact.phoneHref}
                  className="flex items-center gap-2.5 hover:text-brand-700"
                >
                  <Icon name="phone" size={15} className="text-ink-400" />
                  {siteConfig.contact.phone}
                </a>
                <a
                  href={siteConfig.contact.emailHref}
                  className="flex items-center gap-2.5 hover:text-brand-700"
                >
                  <Icon name="mail" size={15} className="text-ink-400" />
                  {siteConfig.contact.email}
                </a>
              </div>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  )
}
