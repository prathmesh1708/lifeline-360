import { api } from './client';

/** Partner earnings ledger (Phase 6) — same shape for the Driver and Partner apps. */
export type LedgerKind = 'earning' | 'cash_collected' | 'payout' | 'adjustment';

export type Earnings = {
  /** Positive: Lifeline 360 owes you. Negative: you collected more cash than you earned. */
  balance: number;
  pendingPayouts: number;
  today: number;
  week: number;
  days: { date: string; amount: number }[];
  entries: { id: string; kind: LedgerKind; amount: number; bookingCode?: string; gross?: number; commission?: number; commissionPercent?: number; note?: string; at: string }[];
  payouts: { id: string; amount: number; status: 'pending' | 'paid' | 'cancelled'; reference?: string; bankLast4?: string; at: string; paidAt?: string }[];
};

export const earningsApi = {
  /** Ambulance drivers → /driver/earnings; delivery riders and the Partner app → /partner/earnings (same handler). */
  get: (base: '/driver' | '/partner' = '/driver') => api<{ data: Earnings }>('GET', `${base}/earnings`).then((r) => r.data),
};

export const LEDGER_TITLE: Record<LedgerKind, string> = {
  earning: 'Trip earning',
  cash_collected: 'Cash collected from customer',
  payout: 'Paid to your bank',
  adjustment: 'Adjustment',
};
