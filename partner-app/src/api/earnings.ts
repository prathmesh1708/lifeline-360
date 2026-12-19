import { api } from './client';
import type { LedgerEntry, PartnerRole } from '../store/types';

/** Balance, ledger and payouts from the server (/api/v1/partner/earnings). */

export type ServerLedgerEntry = {
  id: string;
  kind: 'earning' | 'cash_collected' | 'payout' | 'adjustment';
  /** Signed: what it added to (or took from) the balance. */
  amount: number;
  bookingCode?: string;
  gross?: number;
  commission?: number;
  note?: string;
  at: string;
};
export type ServerEarnings = { balance: number; commissionPercent: number | null; pendingPayouts: number; entries: ServerLedgerEntry[] };

const TITLES: Record<Exclude<ServerLedgerEntry['kind'], 'earning'>, string> = {
  cash_collected: 'Cash you collected',
  payout: 'Payout to your bank',
  adjustment: 'Adjustment by Lifeline',
};

/** Server ledger line → the row the earnings screens show. Only `earning` lines carry a sale and a fee. */
export function ledgerFromServer(e: ServerLedgerEntry, role: PartnerRole): LedgerEntry {
  const earning = e.kind === 'earning';
  return {
    id: e.id,
    ref: e.bookingCode || e.note || 'Lifeline 360',
    title: e.kind === 'earning' ? (role === 'vendor' ? 'Medicine order' : 'Care booking') : TITLES[e.kind],
    at: Date.parse(e.at),
    gross: earning ? (e.gross ?? e.amount) : 0,
    commission: earning ? (e.commission ?? 0) : 0,
    net: e.amount,
    kind: e.kind === 'earning' ? (role === 'vendor' ? 'order' : 'booking') : e.kind === 'cash_collected' ? 'cash' : e.kind,
  };
}

export const earningsApi = {
  get: () => api<{ data: ServerEarnings }>('GET', '/partner/earnings').then((r) => r.data),
};
