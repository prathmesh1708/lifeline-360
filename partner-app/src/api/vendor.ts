import { api } from './client';
import { API_URL } from './config';
import type { Category, Medicine, OrderItem, OrderStatus, RxReadLine, VendorOrder } from '../store/types';

/**
 * Pharmacy endpoints (/api/v1/partner/vendor, Phase 7): store open/closed,
 * catalogue price & stock, and orders offered to or accepted by this pharmacy.
 */

type ServerItem = { medicine: string; name: string; pack: string; rx: boolean; qty: number; mrp: number; price: number; unavailable: boolean; substitute?: string };

export type ServerOrder = {
  id: string;
  code: string;
  status: 'searching' | 'new' | 'quote_sent' | 'packing' | 'ready' | 'picked_up' | 'delivered' | 'cancelled' | 'no_vendor';
  items: ServerItem[];
  needsPrescription: boolean;
  hasPrescription: boolean;
  prescriptionRead: { status: 'pending' | 'done' | 'failed' | 'off'; doctor: string; lines: RxReadLine[] } | null;
  paymentMethod: 'cod' | 'online';
  totals: { items: number; deliveryFee: number; total: number; commission?: number; commissionPercent?: number; vendorShare?: number };
  payment: { status: 'due' | 'paid'; method?: 'online' | 'cash'; amount?: number } | null;
  createdAt: string;
  quoteSentAt?: string;
  readyAt?: string;
  deliveredAt?: string;
  cancelReason?: string;
  customerName: string;
  address: { line?: string; area?: string; city?: string; pincode?: string };
  acceptBy: string | null;
  distanceKm: number | null;
  /** The Lifeline rider collecting it, once one has taken it (hand the order to them). Never a phone number. */
  rider?: { name: string; vehicle?: string; plate?: string } | null;
  /** The rider has collected the medicines. */
  riderHasIt?: boolean;
};

export type ItemEdit = { medicine: string; unavailable?: boolean; price?: number; qty?: number; substitute?: string };

const t = (v?: string | null) => (v ? Date.parse(v) : undefined);

const STATUS: Record<ServerOrder['status'], OrderStatus> = {
  searching: 'rejected', // no longer offered to us
  new: 'new',
  quote_sent: 'quote_sent',
  packing: 'packing',
  ready: 'ready',
  picked_up: 'ready', // with the Lifeline rider, on the way to the customer
  delivered: 'completed',
  cancelled: 'rejected',
  no_vendor: 'rejected',
};

/** The prescription photo, served only to the pharmacy the order is with. */
export const prescriptionUrl = (orderId: string) => `${API_URL}/partner/vendor/orders/${orderId}/prescription`;

/** Server order → the app's order shape. */
export function orderFromServer(o: ServerOrder): VendorOrder {
  const items: OrderItem[] = o.items.map((i) => ({
    medId: i.medicine,
    name: i.name,
    pack: i.pack,
    qty: i.qty,
    price: i.price,
    rx: i.rx,
    packed: false,
    unavailable: i.unavailable,
    substitute: i.substitute || undefined,
  }));
  return {
    id: o.id,
    code: o.code,
    customerName: o.customerName,
    customerArea: o.address.area || o.address.city || '',
    address: [o.address.line, o.address.area, o.address.city, o.address.pincode].filter(Boolean).join(', '),
    distanceKm: o.distanceKm ?? 0,
    placedAt: t(o.createdAt) ?? Date.now(),
    acceptBy: t(o.acceptBy) ?? 0,
    status: STATUS[o.status],
    items,
    prescription: o.hasPrescription
      ? {
          doctor: o.prescriptionRead?.doctor || 'Prescription photo',
          clinic: 'Uploaded by the customer',
          date: '',
          lines: o.prescriptionRead?.lines?.length
            ? o.prescriptionRead.lines.map((l) => [l.text, l.dosage, l.days ? `${l.days} days` : ''].filter(Boolean).join(' · '))
            : o.items.filter((i) => i.rx).map((i) => `${i.name} × ${i.qty}`),
          imageUrl: prescriptionUrl(o.id),
          readStatus: o.prescriptionRead?.status,
          read: o.prescriptionRead?.lines ?? [],
        }
      : undefined,
    payment: o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Paid online',
    deliveryFee: o.totals.deliveryFee,
    seen: o.status !== 'new',
    quoteSentAt: t(o.quoteSentAt),
    readyAt: t(o.readyAt),
    handoverOtp: '', // checked by the server
    // A Lifeline delivery rider (the existing rider card shows them; no phone is shared).
    rider: o.rider ? { name: o.rider.name, phone: '', vehicle: [o.rider.vehicle ? o.rider.vehicle.charAt(0).toUpperCase() + o.rider.vehicle.slice(1) : '', o.rider.plate].filter(Boolean).join(' · ') } : undefined,
    riderHasIt: Boolean(o.riderHasIt),
    completedAt: t(o.deliveredAt),
    rejectReason: o.status === 'cancelled' ? o.cancelReason || 'Cancelled' : o.status === 'searching' || o.status === 'no_vendor' ? 'Passed to another pharmacy' : undefined,
    serverCommission: o.totals.commission,
    // What the pharmacy actually earns (a Lifeline rider's delivery fee is the rider's).
    serverVendorShare: o.totals.vendorShare,
    serverCommissionPercent: o.totals.commissionPercent,
  };
}

export type ServerCatalogue = { categories: { id: string; label: string }[]; items: (Medicine & { stocked: boolean })[] };
type StockFields = Pick<Medicine, 'price' | 'stock' | 'lowStockAt' | 'inStock'>;
type MedicineDetails = Pick<Medicine, 'name' | 'maker' | 'pack' | 'category' | 'mrp' | 'rx'>;

export const vendorApi = {
  store: () => api<{ data: { open: boolean; status: string } }>('GET', '/partner/vendor/store').then((r) => r.data),
  setStore: (open: boolean) => api<{ data: { open: boolean } }>('POST', '/partner/vendor/store', { open }).then((r) => r.data),
  catalogue: () => api<{ data: ServerCatalogue }>('GET', '/partner/vendor/catalogue').then((r) => r.data),
  /** Adds a medicine that isn't in the catalogue yet; customers see it once Lifeline 360 approves it. */
  addMedicine: (body: MedicineDetails & StockFields) =>
    api<{ data: Medicine & { stocked: boolean } }>('POST', '/partner/vendor/catalogue', body).then((r) => r.data),
  /** Price and stock. Details are only saved on this pharmacy's own medicine while it waits for approval. */
  updateItem: (code: string, body: StockFields & Partial<MedicineDetails>) =>
    api<{ data: Medicine & { stocked: boolean } }>('PUT', `/partner/vendor/catalogue/${code}`, body).then((r) => r.data),
  orders: () => api<{ data: ServerOrder[] }>('GET', '/partner/vendor/orders').then((r) => r.data.map(orderFromServer)),
  accept: (id: string, items?: ItemEdit[]) => api<{ data: ServerOrder }>('POST', `/partner/vendor/orders/${id}/accept`, { items }).then((r) => orderFromServer(r.data)),
  requote: (id: string, items: ItemEdit[]) => api<{ data: ServerOrder }>('POST', `/partner/vendor/orders/${id}/quote`, { items }).then((r) => orderFromServer(r.data)),
  reject: (id: string, reason: string) => api('POST', `/partner/vendor/orders/${id}/reject`, { reason }),
  ready: (id: string) => api<{ data: ServerOrder }>('POST', `/partner/vendor/orders/${id}/ready`).then((r) => orderFromServer(r.data)),
  delivered: (id: string, otp: string, cashCollected?: boolean) =>
    api<{ data: ServerOrder }>('POST', `/partner/vendor/orders/${id}/delivered`, { otp, cashCollected }).then((r) => orderFromServer(r.data)),
};

/** Merges the server's categories into the app's (the app keeps its own hidden/order choices). */
export function mergeCategories(local: Category[], server: { id: string; label: string }[]): Category[] {
  const kept = local.filter((c) => server.some((s) => s.id === c.id));
  const added = server.filter((s) => !local.some((c) => c.id === s.id)).map((s) => ({ ...s, hidden: false }));
  return [...kept.map((c) => ({ ...c, label: server.find((s) => s.id === c.id)!.label })), ...added];
}
/**
 * What the pharmacy earns on a delivered order. The server's figure wins: when
 * a Lifeline rider delivered it, the delivery fee went to the rider, so the
 * pharmacy earns the medicines less commission.
 */
export function vendorEarning(o: VendorOrder) {
  if (o.serverVendorShare != null) return o.serverVendorShare;
  const total = o.items.filter((i) => !i.unavailable).reduce((s, i) => s + i.price * i.qty, 0) + (o.deliveryFee || 0);
  return total - (o.serverCommission ?? 0);
}
