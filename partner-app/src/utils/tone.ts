/**
 * Text and fade colours that stay readable on a banner of any background colour
 * the admin picks: dark text on light colours, white on dark ones.
 */
export type Tone = { left: string; right: string; title: string; accent: string; text: string; dark: boolean };

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c: number[]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function bannerTone(background: string | undefined, base: { title: string; accent: string; text: string; tint: string }): Tone {
  const bg = background && /^#[\da-f]{6}$/i.test(background) ? background : base.tint;
  const dark = luminance(bg) < 0.35;
  if (dark) return { left: bg, right: bg, title: '#FFFFFF', accent: '#FFE08A', text: '#F1F5F9', dark };
  // The text side is the same colour, lighter, so the words stand out from the photo side.
  return { left: mix(bg, '#FFFFFF', 0.55), right: bg, title: base.title, accent: base.accent, text: base.text, dark };
}
