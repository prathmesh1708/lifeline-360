import { Alert } from 'react-native';
import { Asset, launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { ApiError, api, loadSession } from './client';
import { API_URL } from './config';
import type { PickedFile } from './medicine';

/**
 * Ayushman (PM-JAY) card and the hospitals that accept it (/app/ayushman,
 * /app/hospitals, Phase 15). The card is verified by Lifeline 360 staff from a
 * photo; only a verified card can ask a hospital for admission.
 */

export type CardStatus = 'none' | 'pending' | 'verified' | 'rejected';

export type AyushmanDoc = {
  type: string;
  title: string;
  description: string;
  numberLabel: string;
  needsExpiry: boolean;
  photoOptional: boolean;
  required: boolean;
  state: 'missing' | 'pending' | 'approved' | 'rejected' | 'expired';
  document: { id: string; number: string; holderName: string; expiryDate: string; fileId?: string; status: string; rejectionReason: string; uploadedAt: string; reviewedAt?: string } | null;
};

/**
 * The one-off charge for verifying the card. It is raised only once an admin
 * has approved the card, so nobody pays for one that is turned down, and the
 * amount is frozen at that moment. `required` is false when an admin has set
 * the charge to 0, which switches the whole thing off.
 */
export type AyushmanFee = {
  required: boolean;
  status: 'none' | 'due' | 'paid';
  amount: number;
  dueAt: string | null;
  paidAt: string | null;
};

export type AyushmanCard = {
  status: CardStatus;
  /** The customer's own id — what the verification charge is paid against. */
  customerId: string;
  number: string;
  holderName: string;
  verifiedAt: string | null;
  rejectionReason: string;
  fee: AyushmanFee;
  documents: AyushmanDoc[];
};

export type Hospital = {
  id: string;
  code: string;
  name: string;
  state: string;
  city: string;
  area: string;
  address: string;
  pincode: string;
  phone: string;
  emergencyPhone: string;
  category: string;
  accreditation: string;
  about: string;
  specialities: string[];
  /** Self-declared by the hospital; `updatedAt` says how fresh the free count is. */
  beds: { total: number; available: number; icu: number; updatedAt: string | null };
  emergency24x7: boolean;
  bloodBank: boolean;
  /** PM-JAY empanelled: treatment on the card is possible here at all. */
  ayushman: boolean;
  /** Patients admitted here on a verified card through Lifeline 360. */
  ayushmanAdmissions: number;
  location: { lat: number; lng: number } | null;
  /** Registered hospitals answer admission requests in the app; the rest are directory rows to call. */
  registered: boolean;
  accepting: boolean;
  distanceKm: number | null;
};

export type HospitalRequestStatus = 'pending' | 'accepted' | 'declined' | 'admitted' | 'completed' | 'cancelled';

export type HospitalRequest = {
  id: string;
  code: string;
  status: HospitalRequestStatus;
  hospital: { code: string; name: string; area: string; city: string; phone: string; address: string };
  patient: { name: string; age?: number; gender?: string; relation?: string };
  ayushman: { number?: string; verified?: boolean };
  speciality: string;
  reason: string;
  preferredDate: string;
  urgency: 'Planned' | 'Urgent' | 'Emergency';
  contactPhone: string;
  attachments: string[];
  response: { message?: string; admitDate?: string; department?: string; contactPerson?: string; contactPhone?: string; respondedAt?: string } | null;
  declineReason: string;
  cancelReason: string;
  admittedAt?: string;
  timeline: { status: string; at: string; by?: string; note?: string }[];
  createdAt: string;
};

const qs = (params: Record<string, unknown>) => {
  const s = Object.entries(params)
    .filter(([, v]) => v !== '' && v != null)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  return s ? `?${s}` : '';
};

/** Uploads a file to one of the Ayushman / hospital multipart endpoints. */
async function postFile(path: string, file: PickedFile, fields: Record<string, string> = {}) {
  const send = async () => {
    const session = await loadSession();
    if (!session) throw new ApiError('Please sign in again.', 401, 'NO_SESSION');
    const body = new FormData();
    body.append('file', file as any);
    for (const [k, v] of Object.entries(fields)) if (v) body.append(k, v);
    let res: Response;
    try {
      res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { Accept: 'application/json', Authorization: `Bearer ${session.accessToken}` }, body });
    } catch {
      throw new ApiError('Cannot reach Lifeline 360. Check your internet connection and try again.', 0, 'NETWORK');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new ApiError(data.fieldErrors?.file || data.message || 'Upload failed. Please try again.', res.status, data.code, data.fieldErrors);
    }
    return data.data;
  };
  try {
    return await send();
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== 'TOKEN_EXPIRED') throw err;
    await ayushmanApi.card(); // the JSON client refreshes the session
    return send();
  }
}

export const ayushmanApi = {
  card: () => api<{ data: AyushmanCard }>('GET', '/app/ayushman').then((r) => r.data),
  /** Send (or replace) one of the documents the admin asks for. Always goes back for review. */
  upload: (type: string, file: PickedFile, fields: { number?: string; holderName?: string; expiryDate?: string }) =>
    postFile(`/app/ayushman/documents/${encodeURIComponent(type)}`, file, { number: fields.number || '', holderName: fields.holderName || '', expiryDate: fields.expiryDate || '' }) as Promise<AyushmanCard>,
};

export const hospitalApi = {
  list: (params: { city?: string; state?: string; speciality?: string; search?: string; lat?: number; lng?: number; registered?: '1' } = {}) =>
    api<{ data: Hospital[] }>('GET', `/app/hospitals${qs(params)}`).then((r) => r.data),
  get: (id: string, at?: { lat: number; lng: number }) => api<{ data: Hospital }>('GET', `/app/hospitals/${id}${at ? qs(at) : ''}`).then((r) => r.data),
  request: (
    hospitalId: string,
    body: {
      patient: { name: string; age?: number; gender?: string; relation?: string };
      speciality?: string;
      reason: string;
      preferredDate?: string;
      urgency?: string;
      contactPhone?: string;
      attachments?: string[];
    },
  ) => api<{ data: HospitalRequest }>('POST', `/app/hospitals/${hospitalId}/requests`, body).then((r) => r.data),
  /** A report or referral letter to attach; returns the file id to send with the request. */
  uploadAttachment: (file: PickedFile) => postFile('/app/hospital-requests/attachments', file).then((d: any) => String(d.id)),
  requests: () => api<{ data: HospitalRequest[] }>('GET', '/app/hospital-requests').then((r) => r.data),
  getRequest: (id: string) => api<{ data: HospitalRequest }>('GET', `/app/hospital-requests/${id}`).then((r) => r.data),
  cancel: (id: string, reason = '') => api<{ data: HospitalRequest }>('POST', `/app/hospital-requests/${id}/cancel`, { reason }).then((r) => r.data),
};

/** Camera or gallery; returns null if cancelled. Photos are scaled down to stay well under 5 MB. */
export function pickDocumentPhoto(source: 'camera' | 'gallery'): Promise<PickedFile | null> {
  const options = { mediaType: 'photo' as const, quality: 0.8 as const, maxWidth: 2000, maxHeight: 2000, selectionLimit: 1 };
  const done = (res: { didCancel?: boolean; errorMessage?: string; assets?: Asset[] }) => {
    if (res.errorMessage) Alert.alert('Could not open', res.errorMessage);
    const a = res.assets?.[0];
    return res.didCancel || !a?.uri ? null : { uri: a.uri, name: a.fileName || `document-${Date.now()}.jpg`, type: a.type || 'image/jpeg' };
  };
  return (source === 'camera' ? launchCamera({ ...options, saveToPhotos: false }) : launchImageLibrary(options)).then(done);
}

/** How each server status reads in the app (and the booking list's status badge). */
export const HOSPITAL_STEP: Record<HospitalRequestStatus, { title: string; badge: string; step: number }> = {
  pending: { title: 'Waiting for the hospital', badge: 'Pending', step: 1 },
  accepted: { title: 'Admission confirmed', badge: 'Confirmed', step: 2 },
  admitted: { title: 'Admitted', badge: 'In progress', step: 3 },
  completed: { title: 'Discharged', badge: 'Completed', step: 4 },
  declined: { title: 'The hospital couldn’t admit you', badge: 'Declined', step: -1 },
  cancelled: { title: 'Request cancelled', badge: 'Cancelled', step: -1 },
};

export const CARD_LABEL: Record<CardStatus, { title: string; text: string }> = {
  none: { title: 'Verify your Ayushman card', text: 'Add a photo of your PM-JAY card once — then you can ask empanelled hospitals for admission.' },
  pending: { title: 'Card under review', text: 'Our team is checking your card. This usually takes a few hours.' },
  verified: { title: 'Ayushman card verified', text: 'You can ask any empanelled hospital below for admission.' },
  rejected: { title: 'Please send your card again', text: 'We couldn’t read the card you sent.' },
};
