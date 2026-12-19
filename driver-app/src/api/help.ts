import { useEffect, useState } from 'react';
import { setting } from './appConfig';
import { api } from './client';

/** Help questions and legal pages written in Admin → App settings → Help & policies. */

export type Faq = { q: string; a: string; logins?: string[] };
export type LegalPage = { title: string; intro?: string; lastUpdated?: string; sections: { id: string; title: string; paragraphs: string[]; list: string[] }[] };

/** `builtIn` shows until the server has answered, and when it has none. */
export function useFaqs(app: 'user' | 'driver' | 'partner', builtIn: Faq[], login?: string): Faq[] {
  const [items, setItems] = useState<Faq[] | null>(null);
  useEffect(() => {
    let live = true;
    api<{ data: { categories: { items: Faq[] }[] } }>('GET', `/public/faqs?app=${app}`, undefined, false)
      .then((r) => live && setItems(r.data.categories.flatMap((c) => c.items)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [app]);
  const mine = (items ?? []).filter((f) => !f.logins?.length || !login || f.logins.includes(login));
  return mine.length ? mine : builtIn;
}

/** undefined while loading, null when the page can't be loaded. */
export function useLegalPage(slug: string | undefined): LegalPage | null | undefined {
  const [found, setFound] = useState<{ slug: string; page: LegalPage | null }>();
  useEffect(() => {
    if (!slug) return undefined;
    let live = true;
    api<{ data: LegalPage }>('GET', `/public/legal/${slug}`, undefined, false)
      .then((r) => live && setFound({ slug, page: r.data }))
      .catch(() => live && setFound({ slug, page: null }));
    return () => {
      live = false;
    };
  }, [slug]);
  return found && found.slug === slug ? found.page : undefined;
}

/** The number behind every "Call support" button: Admin → App settings → Driver app → Support numbers. */
export const driverHelpline = () => setting('emergency.driverHelpline', '1800-360-911');

/** A number as phones and WhatsApp want it in a link. */
export const telLink = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;
export const whatsAppLink = (phone: string) => {
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '');
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
};
