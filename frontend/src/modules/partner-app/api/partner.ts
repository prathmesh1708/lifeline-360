import { Alert } from '@/modules/app-kit/rn';
import { launchCamera, launchImageLibrary, type Asset } from '@/modules/app-kit/native/image-picker';
import { io, type Socket } from 'socket.io-client';
import { REALTIME } from '@/lib/realtime';
import { ApiError, api, loadSession } from './client';
import { API_URL } from './config';
import { formFile } from '@/modules/app-kit/config';

/**
 * Partner onboarding & KYC (/api/v1/partner): profile, bank account,
 * document uploads and submitting for review. The server decides the role
 * from the app (Driver app → driver; Partner app → vendor or caretaker).
 * Same file in the Driver and Partner apps.
 */

export type PartnerStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'suspended';
export type DocState = 'missing' | 'pending' | 'approved' | 'rejected' | 'expired';

export type ChecklistItem = {
  type: string;
  title: string;
  description: string;
  numberLabel: string;
  needsExpiry: boolean;
  /** The number / expiry alone is accepted; the photo can be skipped. */
  photoOptional?: boolean;
  required: boolean;
  state: DocState;
  document: null | {
    id: string;
    number: string;
    expiryDate: string; // YYYY-MM-DD
    fileId: string | null; // null = sent without a photo
    status: 'pending' | 'approved' | 'rejected';
    rejectionReason: string;
    uploadedAt: string;
  };
};

export type PartnerState = {
  partner: {
    id: string;
    role: 'driver' | 'vendor' | 'caretaker';
    status: PartnerStatus;
    displayName: string;
    city: string;
    area: string;
    details: Record<string, any>;
    profileCompleted: boolean;
    bank: { holder: string; bankName: string; ifsc: string; last4: string };
    rejectionReason: string;
    submittedAt?: string;
    approvedAt?: string;
  };
  documents: ChecklistItem[];
  /** What still stops submitting (empty = ready). */
  blockers: string[];
};

export type PickedFile = { uri: string; name: string; type: string; file?: File };

export const partnerApi = {
  me: () => api<{ data: PartnerState }>('GET', '/partner/me').then((r) => r.data),
  updateProfile: (body: { displayName: string; city: string; area?: string; details: Record<string, any> }) =>
    api<{ data: PartnerState }>('PUT', '/partner/profile', body).then((r) => r.data),
  /** The shop's / home base's GPS position on its own, so nearby orders can be routed to it. */
  setLocation: (location: { lat: number; lng: number }) => api<{ data: PartnerState }>('PUT', '/partner/location', location).then((r) => r.data),
  updateBank: (body: { holder: string; bankName: string; ifsc: string; accountNumber: string }) =>
    api<{ data: PartnerState }>('PUT', '/partner/bank', body).then((r) => r.data),
  submit: () => api<{ data: PartnerState }>('POST', '/partner/submit').then((r) => r.data),

  /** Multipart upload (fetch, not the JSON helper). Retries once with a refreshed token. */
  async uploadDocument(type: string, file: PickedFile | null, fields: { number?: string; expiryDate?: string }): Promise<PartnerState> {
    const send = async () => {
      const session = await loadSession();
      if (!session) throw new ApiError('Please sign in again.', 401, 'NO_SESSION');
      const body = new FormData();
      if (file) body.append('file', await formFile(file), file.name);
      if (fields.number) body.append('number', fields.number);
      if (fields.expiryDate) body.append('expiryDate', fields.expiryDate);
      let res: Response;
      try {
        res = await fetch(`${API_URL}/partner/documents/${encodeURIComponent(type)}`, {
          method: 'POST',
          headers: { Accept: 'application/json', Authorization: `Bearer ${session.accessToken}` },
          body,
        });
      } catch {
        throw new ApiError('Cannot reach Lifeline 360. Check your internet connection and try again.', 0, 'NETWORK');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(data.message || 'Upload failed. Please try again.', res.status, data.code, data.fieldErrors);
      return data.data as PartnerState;
    };
    try {
      return await send();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TOKEN_EXPIRED') {
        await partnerApi.me(); // goes through the JSON client, which refreshes the session
        return send();
      }
      throw err;
    }
  },
};

const toPicked = (a?: Asset): PickedFile | null =>
  a?.uri ? { uri: a.uri, name: a.fileName || `document-${Date.now()}.jpg`, type: a.type || 'image/jpeg', file: a.file } : null;

/**
 * Asks "Camera or Gallery?", then returns the photo (or null if cancelled).
 * Photos are scaled down to stay well under 5 MB. `selfie` is a photo of the
 * person rather than of a document.
 */
export function pickDocumentPhoto({ selfie = false } = {}): Promise<PickedFile | null> {
  const options = { mediaType: 'photo' as const, quality: 0.8 as const, maxWidth: selfie ? 1000 : 2000, maxHeight: selfie ? 1000 : 2000, selectionLimit: 1 };
  return new Promise((resolve) => {
    const done = (res: { didCancel?: boolean; errorMessage?: string; assets?: Asset[] }) => {
      if (res.errorMessage) Alert.alert('Could not open', res.errorMessage);
      resolve(res.didCancel ? null : toPicked(res.assets?.[0]));
    };
    Alert.alert(selfie ? 'Add your photo' : 'Add document photo', selfie ? 'Face the camera in good light, without a helmet, mask or sunglasses.' : 'Make sure the whole document is in the frame and the text is readable.', [
      { text: 'Take photo', onPress: () => launchCamera({ ...options, saveToPhotos: false, ...(selfie ? { cameraType: 'front' as const } : {}) }).then(done) },
      { text: 'Choose from gallery', onPress: () => launchImageLibrary(options).then(done) },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
    ]);
  });
}

/** "DD/MM/YYYY" (what people type) ↔ "YYYY-MM-DD" (what the server stores). */
export const dmyToIso = (v: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};
export const isoToDmy = (v?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

/** First field error, or the message — for showing under a form. */
export const errorText = (e: unknown) => {
  const err = e as ApiError;
  return err?.fieldErrors ? Object.values(err.fieldErrors)[0] : err?.message || 'Something went wrong.';
};

/* ------------------------------------------------------------------ socket */

let partnerSocket: Socket | null = null;

/** Connects once for live vendor orders and caretaker booking offers. */
export function connectPartnerLive(handlers: Record<string, (data: any) => void>) {
  if (partnerSocket) {
    partnerSocket.removeAllListeners();
  } else {
    partnerSocket = io(API_URL.replace(/\/api\/v1$/, ''), {
      path: '/api/socket.io',
      transports: ['websocket', 'polling'],
      autoConnect: REALTIME,
      auth: (cb) => {
        loadSession().then((s) => cb({ token: s?.accessToken }));
      },
      reconnectionDelayMax: 10000,
    });
  }
  for (const [event, fn] of Object.entries(handlers)) partnerSocket.on(event, fn);
  partnerSocket.on('connect_error', () => {
    loadSession()
      .then((s) => (s ? partnerApi.me() : null))
      .catch(() => {});
  });
  return partnerSocket;
}

export function disconnectPartnerLive() {
  partnerSocket?.removeAllListeners();
  partnerSocket?.disconnect();
  partnerSocket = null;
}
