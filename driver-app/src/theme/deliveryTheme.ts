/**
 * Design system tokens for Lifeline Driver (Medical Delivery Rider mode).
 * Scoped to medicine delivery riders so the ambulance console keeps its navy-alert palette.
 */
export const R = {
  teal: '#009F87',
  tealDark: '#007E6B',
  tealDeep: '#0B463D',
  blue: '#2455D6',
  blueSoft: '#EEF3FF',
  navy: '#172554',
  bg: '#F7FAFA',
  card: '#FFFFFF',
  surfaceSoft: '#F1F5F6',
  success: '#16B981',
  mint: '#DDF8F0',
  mintSoft: '#ECFCF6',
  mintBorder: '#AEEBD9',
  text: '#172554',
  textSecondary: '#7B8498',
  textBody: '#475569',
  border: '#E7ECEF',
  error: '#EF4444',
  errorSoft: '#FEE2E2',

  radiusCard: 22,
  radiusSheet: 24,
  radiusInner: 16,
  radiusPill: 999,

  shadowCard: '0px 2px 8px rgba(23, 37, 84, 0.04), 0px 10px 24px -10px rgba(23, 37, 84, 0.08)',
  shadowMint: '0px 10px 26px -8px rgba(0, 159, 135, 0.28)',
  shadowFloat: '0px 12px 32px -6px rgba(23, 37, 84, 0.14), 0px 2px 6px rgba(23, 37, 84, 0.05)',
} as const;

export type OrderBadgeTone = 'new' | 'accepted' | 'picked_up' | 'in_transit' | 'delivered' | 'cancelled';

export const ORDER_STATUS_STYLES: Record<
  OrderBadgeTone,
  { label: string; bg: string; fg: string; dot: string; border: string }
> = {
  new: { label: 'New', bg: '#EEF3FF', fg: '#2455D6', dot: '#2455D6', border: '#C7D7FE' },
  accepted: { label: 'Accepted', bg: '#F3E8FF', fg: '#7C3AED', dot: '#7C3AED', border: '#DDD6FE' },
  picked_up: { label: 'Picked Up', bg: '#FFEDD5', fg: '#EA580C', dot: '#EA580C', border: '#FED7AA' },
  in_transit: { label: 'In Transit', bg: '#DDF8F0', fg: '#009F87', dot: '#009F87', border: '#AEEBD9' },
  delivered: { label: 'Delivered', bg: '#DCFCE7', fg: '#15803D', dot: '#16B981', border: '#BBF7D0' },
  cancelled: { label: 'Cancelled', bg: '#FEE2E2', fg: '#DC2626', dot: '#EF4444', border: '#FECACA' },
};

/** Maps a real backend DeliveryStatus into a visual badge tone. */
export function statusToTone(status: string): OrderBadgeTone {
  switch (status) {
    case 'offered':
    case 'searching':
      return 'new';
    case 'assigned':
      return 'accepted';
    case 'picked_up':
      return 'in_transit';
    case 'delivered':
      return 'delivered';
    case 'cancelled':
    case 'no_rider':
      return 'cancelled';
    default:
      return 'new';
  }
}
