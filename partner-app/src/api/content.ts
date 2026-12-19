import defaults from '../data/contentDefaults.json';

/**
 * Texts and pictures from Admin → App settings.
 *
 * The originals ship with the app (data/contentDefaults.json, written by
 * `npm run content:export` in backend/). The server sends only what an admin has
 * changed, so every screen has something to show offline and before it answers.
 */
type Content = typeof defaults;
let values: Content = defaults;

export const setContent = (changed?: Partial<Content>) => {
  values = { ...defaults, ...changed };
};

export const content = <K extends keyof Content>(key: K): Content[K] => values[key];

/** Picture, title and text of one "nothing here yet" screen. */
export const emptyScreen = (key: 'partner.vendor.empty' | 'partner.caretaker.empty', id: string) => {
  const { image, title, text } = values[key].find((e) => e.id === id) ?? { image: '', title: '', text: '' };
  return { image, title, text };
};
