/**
 * Design tokens for the Lifeline Medical Partner app (pharmacy / medical vendor mode)
 * on the web. Scoped to the vendor role so the caretaker tabs keep their lavender
 * palette and the native app keeps its own flat look.
 *
 * Same palette as the medical delivery rider console (driver-app/theme/deliveryTheme.ts)
 * so partners and riders read as one product.
 */
export const P = {
  // Brand
  teal: '#009F87',
  tealDark: '#007E6B',
  tealDeep: '#0B463D',
  blue: '#2455D6',
  blueSoft: '#EEF3FF',
  navy: '#172554',

  // Surfaces
  bg: '#F7FAFA',
  card: '#FFFFFF',
  surfaceSoft: '#F1F5F6',
  border: '#E7ECEF',
  borderSoft: '#F0F4F5',

  // Ink
  text: '#172554',
  textBody: '#475569',
  textSecondary: '#7B8498',
  textFaint: '#9AA5B8',

  // Accents
  mint: '#DDF8F0',
  mintSoft: '#ECFCF6',
  mintBorder: '#AEEBD9',
  success: '#16B981',
  successSoft: '#DCFCE7',
  successText: '#15803D',
  warning: '#F59E0B',
  warningSoft: '#FFF4E0',
  warningPeach: '#FFEDD5',
  warningText: '#B45309',
  error: '#EF4444',
  errorSoft: '#FEE2E2',
  errorText: '#B91C1C',
  violet: '#7C3AED',
  violetSoft: '#F3E8FF',

  // Shape
  radiusCard: 22,
  radiusSheet: 24,
  radiusInner: 16,
  radiusChip: 14,
  radiusPill: 999,

  // Elevation (soft, never heavy)
  shadowCard: '0px 2px 8px rgba(23, 37, 84, 0.04), 0px 10px 24px -10px rgba(23, 37, 84, 0.08)',
  shadowRaised: '0px 12px 32px -6px rgba(23, 37, 84, 0.14), 0px 2px 6px rgba(23, 37, 84, 0.05)',
  shadowMint: '0px 10px 26px -8px rgba(0, 159, 135, 0.28)',
} as const;

/** Visual treatment per order status. Keys are the app's own OrderStatus values. */
export const ORDER_TONES: Record<string, { label: string; bg: string; fg: string; dot: string; border: string }> = {
  new: { label: 'New', bg: '#EEF3FF', fg: '#2455D6', dot: '#2455D6', border: '#C7D7FE' },
  quote_sent: { label: 'Quote sent', bg: '#FFF4E0', fg: '#B45309', dot: '#F59E0B', border: '#FDE4B4' },
  packing: { label: 'Packing', bg: '#F3E8FF', fg: '#7C3AED', dot: '#7C3AED', border: '#DDD6FE' },
  ready: { label: 'Ready', bg: '#DDF8F0', fg: '#009F87', dot: '#009F87', border: '#AEEBD9' },
  completed: { label: 'Completed', bg: '#DCFCE7', fg: '#15803D', dot: '#16B981', border: '#BBF7D0' },
  rejected: { label: 'Rejected', bg: '#F1F5F6', fg: '#64748B', dot: '#94A3B8', border: '#E2E8F0' },
};

export type StockTone = 'in' | 'low' | 'out';

/** Colour language for stock levels: green in stock, orange low, red out. */
export const STOCK_TONES: Record<StockTone, { label: string; bg: string; fg: string; border: string }> = {
  in: { label: 'In stock', bg: '#DCFCE7', fg: '#15803D', border: '#BBF7D0' },
  low: { label: 'Low stock', bg: '#FFEDD5', fg: '#B45309', border: '#FED7AA' },
  out: { label: 'Out of stock', bg: '#FEE2E2', fg: '#B91C1C', border: '#FECACA' },
};
