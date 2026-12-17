import React from 'react';
import { motion } from 'motion/react';
import { Home, Package, User, Wallet } from 'lucide-react';
import { R } from '../theme/deliveryTheme';

export type RiderTabItem = {
  key: string;
  name: 'Home' | 'Trips' | 'Earnings' | 'Profile';
  label: string;
  badge?: number;
};

const ICONS = {
  Home,
  Trips: Package,
  Earnings: Wallet,
  Profile: User,
} as const;

const SPRING = { type: 'spring', stiffness: 460, damping: 32 } as const;

/**
 * Floating pill bottom navigation for Lifeline Driver Medical Delivery riders.
 * Respects mobile safe areas and provides clear labels + animated mint active pill.
 */
export default function DeliveryBottomNav({
  items,
  activeIndex,
  bottomInset = 0,
  onSelect,
}: {
  items: RiderTabItem[];
  activeIndex: number;
  bottomInset?: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div
      className="relative z-40 flex shrink-0 justify-center px-3 pt-2"
      style={{
        backgroundColor: R.bg,
        paddingBottom: Math.max(bottomInset, 12),
      }}>
      <nav
        aria-label="Medical rider navigation"
        className="mx-auto flex w-full items-center justify-between rounded-[24px] border bg-white/95 px-2 py-1.5 backdrop-blur-xl"
        style={{
          borderColor: R.border,
          boxShadow: R.shadowFloat,
        }}>
        {items.map((item, idx) => {
          const active = idx === activeIndex;
          const Icon = ICONS[item.name] || Home;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={item.badge ? `${item.label}, ${item.badge} pending` : item.label}
              onClick={() => onSelect(idx)}
              className="relative flex flex-1 cursor-pointer flex-col items-center justify-center rounded-[18px] py-1.5 transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009F87]"
              style={{ minHeight: 52 }}>
              {active ? (
                <motion.div
                  layoutId="rider-nav-pill"
                  transition={SPRING}
                  className="absolute inset-0 rounded-[18px]"
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${R.mint} 0%, ${R.mintSoft} 100%)`,
                    border: `1px solid ${R.mintBorder}`,
                  }}
                />
              ) : null}

              <div className="relative z-10 flex items-center justify-center">
                <motion.div
                  animate={{ y: active ? -1 : 0, scale: active ? 1.06 : 1 }}
                  transition={SPRING}>
                  <Icon
                    size={21}
                    strokeWidth={active ? 2.25 : 1.8}
                    color={active ? R.teal : R.textSecondary}
                  />
                </motion.div>
                {item.badge && item.badge > 0 ? (
                  <span
                    className="absolute -top-1 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                    style={{ backgroundColor: R.error }}>
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                ) : null}
              </div>

              <span
                className="relative z-10 mt-1 text-[11px] leading-none tracking-tight"
                style={{
                  color: active ? R.teal : R.textSecondary,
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
