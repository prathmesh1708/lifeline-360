import { Alert } from 'react-native';
import { launchCamera, launchImageLibrary, type Asset } from 'react-native-image-picker';
import { ApiError, api, loadSession } from './client';
import { API_URL } from './config';
import { getUserSocket, type LatLng } from './ambulance';

/**
 * Medicine orders (/api/v1/app/medicine, Phase 7). The order goes to the
 * nearest partner pharmacy that has the medicines; it may send back changes
 * (a quote) for you to approve, then packs and delivers. You give the
 * delivery person the 4-digit code shown in the app.
 */

export type MedicineStatus = 'searching' | 'new' | 'quote_sent' | 'packing' | 'ready' | 'picked_up' | 'delivered' | 'cancelled' | 'no_vendor';

export type MedicineOrder = {
  id: string;
  code: string;
  status: MedicineStatus;
  items: { medicine: string; name: string; pack: string; rx: boolean; qty: number; mrp: number; price: number; unavailable: boolean; substitute?: string }[];
  needsPrescription: boolean;
  hasPrescription: boolean;
  paymentMethod: 'cod' | 'online';
  totals: { items: number; deliveryFee: number; total: number };
  payment: { status: 'due' | 'paid'; method?: 'online' | 'cash'; amount?: number } | null;
  vendor: { name?: string; area?: string } | null;
  deliveryOtp?: string;
  address?: { label?: string; line: string; area?: string; city?: string; pincode?: string; location?: LatLng };
  /** The Lifeline delivery partner carrying it, once one has taken it. Never a phone number. Null while the pharmacy delivers it itself. */
  rider?: { name: string; vehicle?: string; plate?: string; /** Their approved photo, only while they are on the way. */ photoUrl?: string | null } | null;
  /** The delivery to follow on the map (followDelivery). */
  deliveryId?: string | null;
  cancelReason?: string;
  /** Set when no pharmacy could take the order: no_open_store | out_of_range | not_stocked | all_declined. */
  noVendorReason?: string;
  noVendorMessage?: string;
  createdAt: string;
  timeline: { status: MedicineStatus; at: string; by?: string; note?: string }[];
};

/** What partner pharmacies can deliver to an address right now (codes only, never stock counts). */
export type Availability = { stores: number; available: string[]; reason: 'no_open_store' | 'out_of_range' | 'not_stocked' | null; message: string };

/** One medicine read off an uploaded prescription, with today's catalogue price (an estimate). */
export type RxReadLine = { text: string; dosage: string; days: number; qty: number; status: 'matched' | 'suggested' | 'unmatched'; medicine?: string; name?: string; pack?: string; price?: number; mrp?: number; rx?: boolean };
export type RxRead = { status: 'pending' | 'done' | 'failed' | 'off'; isPrescription: boolean; doctor: string; lines: RxReadLine[]; estimate: number };

export type PickedFile = { uri: string; name: string; type: string };

/** The prescription chosen for the current cart (kept until the order is placed). */
let pendingRx: { fileId: string; name: string } | null = null;
export const currentPrescription = () => pendingRx;
export const clearPrescription = () => {
  pendingRx = null;
};

export const medicineApi = {
  create: (body: {
    items: { medicine: string; qty: number }[];
    address: { label?: string; line: string; area?: string; city: string; pincode?: string; location?: LatLng };
    paymentMethod: 'cod' | 'online';
    prescriptionFileId?: string;
  }) => api<{ data: MedicineOrder }>('POST', '/app/medicine/orders', body).then((r) => r.data),
  list: () => api<{ data: MedicineOrder[] }>('GET', '/app/medicine/orders').then((r) => r.data),
  get: (id: string) => api<{ data: MedicineOrder }>('GET', `/app/medicine/orders/${id}`).then((r) => r.data),
  /** Where the rider is and the way to you; null while no rider has the order. */
  tracking: (id: string) => api<{ data: RiderTrack | null }>('GET', `/app/medicine/orders/${id}/tracking`).then((r) => r.data),
  respondToQuote: (id: string, accept: boolean) => api<{ data: MedicineOrder }>('POST', `/app/medicine/orders/${id}/quote`, { accept }).then((r) => r.data),
  cancel: (id: string, reason = '') => api<{ data: MedicineOrder }>('POST', `/app/medicine/orders/${id}/cancel`, { reason }).then((r) => r.data),
  availability: (address: { city?: string; pincode?: string; location?: LatLng }, items?: string[]) =>
    api<{ data: Availability }>('POST', '/app/medicine/availability', { address: { city: address.city || '', pincode: address.pincode || '', location: address.location }, items }).then((r) => r.data),
  retry: (id: string) => api<{ data: MedicineOrder }>('POST', `/app/medicine/orders/${id}/retry`).then((r) => r.data),
  /** What was read off an uploaded prescription (status 'pending' while it's being read). */
  prescriptionRead: (fileId: string) => api<{ data: RxRead }>('GET', `/app/medicine/prescriptions/${fileId}`).then((r) => r.data),

  /** Uploads the prescription photo (private: only you, the pharmacy on your order and Lifeline staff can see it). */
  async uploadPrescription(file: PickedFile): Promise<string> {
    const send = async () => {
      const session = await loadSession();
      if (!session) throw new ApiError('Please sign in again.', 401, 'NO_SESSION');
      const body = new FormData();
      body.append('file', file as any);
      let res: Response;
      try {
        res = await fetch(`${API_URL}/app/medicine/prescriptions`, {
          method: 'POST',
          headers: { Accept: 'application/json', Authorization: `Bearer ${session.accessToken}` },
          body,
        });
      } catch {
        throw new ApiError('Cannot reach Lifeline 360. Check your internet connection and try again.', 0, 'NETWORK');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(data.fieldErrors?.file || data.message || 'Upload failed. Please try again.', res.status, data.code, data.fieldErrors);
      return String(data.data.fileId);
    };
    let fileId: string;
    try {
      fileId = await send();
    } catch (err) {
      if (!(err instanceof ApiError) || err.code !== 'TOKEN_EXPIRED') throw err;
      await medicineApi.list(); // the JSON client refreshes the session
      fileId = await send();
    }
    pendingRx = { fileId, name: file.name };
    return fileId;
  },
};

/** Camera or gallery; returns null if cancelled. Photos are scaled down to stay well under 5 MB. */
export function pickPrescriptionPhoto(source: 'camera' | 'gallery'): Promise<PickedFile | null> {
  const options = { mediaType: 'photo' as const, quality: 0.8 as const, maxWidth: 2000, maxHeight: 2000, selectionLimit: 1 };
  const done = (res: { didCancel?: boolean; errorMessage?: string; assets?: Asset[] }) => {
    if (res.errorMessage) Alert.alert('Could not open', res.errorMessage);
    const a = res.assets?.[0];
    return res.didCancel || !a?.uri ? null : { uri: a.uri, name: a.fileName || `prescription-${Date.now()}.jpg`, type: a.type || 'image/jpeg' };
  };
  return (source === 'camera' ? launchCamera({ ...options, saveToPhotos: false }) : launchImageLibrary(options)).then(done);
}

/** How each server status reads in the app (and the booking list's status badge). */
export const MEDICINE_STEP: Record<MedicineStatus, { title: string; badge: string; step: number }> = {
  searching: { title: 'Finding a pharmacy', badge: 'Confirmed', step: 0 },
  new: { title: 'Waiting for the pharmacy', badge: 'Confirmed', step: 0 },
  quote_sent: { title: 'Please review the changes', badge: 'Action needed', step: 1 },
  packing: { title: 'Pharmacist verified · packing', badge: 'Preparing', step: 2 },
  ready: { title: 'Packed · on its way soon', badge: 'Out for delivery', step: 3 },
  picked_up: { title: 'On the way to you', badge: 'Out for delivery', step: 3 },
  delivered: { title: 'Delivered', badge: 'Delivered', step: 4 },
  cancelled: { title: 'Order cancelled', badge: 'Cancelled', step: -1 },
  no_vendor: { title: 'No pharmacy available', badge: 'Action needed', step: -1 },
};

export type RiderPosition = { lat: number; lng: number; heading?: number };

/** The rider on the map: last position, the way to you and the time left. */
export type RiderTrack = {
  rider: RiderPosition;
  stage: 'assigned' | 'picked_up';
  /** Encoded road route; null when there is none and the map draws a direct line. */
  polyline: string | null;
  /** The pharmacy, while the rider still has to collect the medicines. */
  via: LatLng | null;
  /** Null until the medicines are picked up. */
  etaMinutes: number | null;
  distanceKm: number | null;
};

/**
 * Follows a Lifeline rider live (socket room `delivery:<id>`). Starts with
 * their last known position, then each move and new route as it happens; while
 * the socket is down it asks every 5 s instead. Returns a stop function.
 */
export function followDelivery(orderId: string, deliveryId: string, onTrack: (t: RiderTrack | null) => void) {
  const s = getUserSocket();
  let track: RiderTrack | null = null;
  let live = true;
  let moves = 0;
  const set = (next: RiderTrack | null) => {
    track = next;
    if (live) onTrack(next);
  };
  const load = () => {
    const before = moves;
    medicineApi
      .tracking(orderId)
      .then((t) => {
        // A move that arrived while this was loading is newer than its position.
        if (t && track && moves !== before) set({ ...t, rider: track.rider });
        else set(t);
      })
      .catch(() => {});
  };
  const onMove = ({ etaMinutes, distanceKm, ...rider }: RiderPosition & Pick<RiderTrack, 'etaMinutes' | 'distanceKm'>) => {
    moves++;
    if (track) set({ ...track, rider, etaMinutes, distanceKm });
    else load();
  };
  const onRoute = (r: Omit<RiderTrack, 'rider'>) => {
    if (track) set({ ...track, ...r });
  };
  const watch = () => {
    s.emit('delivery:watch', deliveryId);
    load();
  };
  s.on('connect', watch);
  s.on('rider:location', onMove);
  s.on('rider:route', onRoute);
  if (s.connected) watch();
  else load();
  const poll = setInterval(() => {
    if (!s.connected) load();
  }, 5000);
  return () => {
    live = false;
    clearInterval(poll);
    s.emit('delivery:unwatch', deliveryId);
    s.off('connect', watch);
    s.off('rider:location', onMove);
    s.off('rider:route', onRoute);
  };
}

/** The rider's photo as an image source (undefined shows their initials). */
export const riderPhoto = (rider?: MedicineOrder['rider']) =>
  rider?.photoUrl ? { uri: `${API_URL.replace(/\/api\/v1$/, '')}${rider.photoUrl}` } : undefined;
