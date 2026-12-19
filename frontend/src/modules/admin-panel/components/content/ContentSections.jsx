import { useSearchParams } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { Alert, Spinner } from '../common/ui'
import ContentGroup from './ContentGroup'

/** Pages a button can open, offered while typing a link. */
const PAGES = ['/', '/#download', '/#services', '/services', '/services/ambulance', '/services/nursing-caretaker', '/services/medicine', '/services/laboratory', '/services/blood-bank', '/ayushman-hospitals', '/membership', '/partners', '/partners#register', '/about', '/contact', '/faqs', '/privacy-policy', '/terms']

/**
 * Side menu plus the chosen section. `menu` is [{ heading, items }]; an item is
 * the key of a content group, or { key, label, render } for anything else.
 * The open section is in the address, so it can be linked to and Back works.
 */
export default function ContentSections({ menu, content }) {
  const [params, setParams] = useSearchParams()
  if (!content.ready) return content.notice.error ? <Alert>{content.notice.error}</Alert> : <Spinner />

  const byKey = new Map(content.groups.map((g) => [g.key, g]))
  const groups = menu
    .map(({ heading, items }) => ({
      heading,
      items: items.map((item) => (typeof item === 'string' ? byKey.get(item) && { key: item, label: byKey.get(item).label, group: byKey.get(item) } : item)).filter(Boolean),
    }))
    .filter((g) => g.items.length)
  const all = groups.flatMap((g) => g.items)
  const active = all.find((i) => i.key === params.get('section')) ?? all[0]
  const open = (key) => {
    content.clearNotice()
    setParams((p) => {
      const next = new URLSearchParams(p)
      next.set('section', key)
      return next
    })
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
      <nav aria-label="Sections" className="lg:sticky lg:top-4 lg:self-start">
        <select aria-label="Section" value={active.key} onChange={(e) => open(e.target.value)} className="h-11 w-full rounded-lg border border-ink-200 bg-white px-3 text-sm font-medium lg:hidden">
          {groups.map((g) => (
            <optgroup key={g.heading} label={g.heading}>
              {g.items.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
            </optgroup>
          ))}
        </select>
        <div className="hidden space-y-5 lg:block">
          {groups.map((g) => (
            <div key={g.heading}>
              <p className="mb-1 px-3 text-xs font-semibold text-ink-500">{g.heading}</p>
              {g.items.map((i) => (
                <button key={i.key} type="button" onClick={() => open(i.key)} aria-current={active.key === i.key ? 'page' : undefined} className={cn('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium', active.key === i.key ? 'bg-brand-50 text-brand-700' : 'text-ink-600 hover:bg-ink-100')}>
                  {i.label}
                  {i.group && content.changedKeys(i.group).length ? <span className="h-2 w-2 shrink-0 rounded-full bg-warning" role="img" aria-label="Unsaved changes" /> : null}
                </button>
              ))}
            </div>
          ))}
        </div>
      </nav>
      <div className="min-w-0">{active.group ? <ContentGroup key={active.key} group={active.group} content={content} /> : <div key={active.key}>{active.render()}</div>}</div>
      <datalist id="site-pages">{PAGES.map((p) => <option key={p} value={p} />)}</datalist>
    </div>
  )
}
