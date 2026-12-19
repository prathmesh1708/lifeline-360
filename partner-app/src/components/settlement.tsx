import React from 'react';
import { T, colors, rupees } from '../ui';
import { bankLabel } from '../store/PartnerStore';
import type { BankAccount } from '../store/types';

/**
 * The settlement balance, shown the same way on every earnings screen. Payouts
 * are sent by Lifeline's finance team (Admin → Finance → Payouts), so there is
 * no withdraw button here.
 */
export const settlementOf = (balance: number) =>
  balance < 0 ? { label: 'You owe Lifeline', amount: rupees(-balance) } : { label: 'Balance to be settled', amount: rupees(balance) };

export function SettlementNote({ balance, pending, bank }: { balance: number; pending: number; bank: BankAccount }) {
  const text =
    pending > 0
      ? `${rupees(pending)} is on its way to ${bankLabel(bank)}.`
      : balance < 0
        ? 'You have collected more cash than you have earned. It comes off your next earnings.'
        : balance > 0
          ? `Lifeline will send this to ${bankLabel(bank)}.`
          : 'Nothing to settle right now.';
  return (
    <T size={12} color={colors.muted} lh={17} style={{ marginTop: 2 }}>
      {text}
    </T>
  );
}
