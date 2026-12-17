import React from 'react';
import { motion } from 'motion/react';
import { BarChart3, Package, ShoppingBag, User } from 'lucide-react';
import { P } from '../theme/pharmacyTheme';

export type PharmacyTabItem = {
  key: string;
  name: 'VendorOrders' | 'VendorCatalogue' | 'VendorEarnings' | 'VendorProfile';
  label: string;
  badge?: number;
};

const ICONS = {
  VendorOrders: ShoppingBag,
  VendorCatalogue: Package,
  VendorEarnings: BarChart3,
  VendorProfile: User,
} as const;

const SPRING = { type: 'spring', stiffness: 460, damping: 32 } as const;

/**
 * Floating pill bottom navigation for the pharmacy side of the Partner app
 * (web only). Mint pill behind the selected tab, labels under the icons, and
 * the device safe area respected. Caretakers keep the LumaBar.
 */
export default function PharmacyBottomNav({
  items,
  activeIndex,
  bottomInset = 0,
  onSelect,
}: {
  items: PharmacyTabItem[];
  activeIndex: number;
  bottomInset?: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div
      className="relative z-40 flex shrink-0 justify-center px-3 pt-2"
      style={{ backgroundColor: P.bg, paddingBottom: Math.max(bottomInset, 12) }}>
      <nav
        aria-label="Lifeline Medical Partner"
        className="mx-auto flex w-full items-center justify-between rounded-[24px] border bg-white/95 px-2 py-1.5 backdrop-blur-xl"
        style={{ borderColor: P.border, boxShadow: P.shadowRaised }}>
        {items.map((item, idx) => {
          const active = idx === activeIndex;
          const Icon = ICONS[item.name] ?? ShoppingBag;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={item.badge ? `${item.label}, ${item.badge} new` : item.label}
              onClick={() => onSelect(idx)}
              className="relative flex flex-1 cursor-pointer flex-col items-center justify-center rounded-[18px] py-1.5 transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009F87]"
              style={{ minHeight: 52 }}>
              {active ? (
                <motion.div
                  layoutId="pharmacy-nav-pill"
                  transition={SPRING}
                  className="absolute inset-0 rounded-[18px]"
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${P.mint} 0%, ${P.mintSoft} 100%)`,
                    border: `1px solid ${P.mintBorder}`,
                  }}
                />
              ) : null}

              <div className="relative z-10 flex items-center justify-center">
                <motion.div animate={{ y: active ? -1 : 0, scale: active ? 1.06 : 1 }} transition={SPRING}>
                  <Icon size={21} strokeWidth={active ? 2.25 : 1.8} color={active ? P.teal : P.textSecondary} />
                </motion.div>
                {item.badge && item.badge > 0 ? (
                  <span
                    className="absolute -top-1 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                    style={{ backgroundColor: P.error }}>
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                ) : null}
              </div>

              <span
                className="relative z-10 mt-1 text-[11px] leading-none tracking-tight"
                style={{
                  color: active ? P.teal : P.textSecondary,
                  fontFamily: active ? 'PlusJakartaSans-Bold, sans-serif' : 'PlusJakartaSans-Medium, sans-serif',
                }}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
