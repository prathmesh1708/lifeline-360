import { api, loadSession, saveSession } from './client';
import { currentPushToken, stopPush } from './push';
import { CLIENT_APP } from './config';

export type ApiUser = {
  id: string;
  phone: string; // +91XXXXXXXXXX
  name: string;
  email: string;
  gender: '' | 'Male' | 'Female' | 'Other';
  dob: string; // YYYY-MM-DD
  bloodGroup: string;
  language: string;
  roles: string[];
  status: string;
  profileCompleted: boolean;
};

/** Phone sign-in endpoints (/api/v1/auth). Phones are sent as 10 digits; the server adds +91. */
export const authApi = {
  sendOtp: (phone: string) =>
    api<{ data: { expiresIn: number; resendAfter: number } }>('POST', '/auth/otp/send', { phone, app: CLIENT_APP }, false),

  async verifyOtp(phone: string, code: string, role?: 'vendor' | 'caretaker') {
    const res = await api<{ data: { accessToken: string; refreshToken: string; isNewUser: boolean; user: ApiUser } }>(
      'POST',
      '/auth/otp/verify',
      { phone, code, app: CLIENT_APP, ...(role ? { role } : {}) },
      false,
    );
    await saveSession({ accessToken: res.data.accessToken, refreshToken: res.data.refreshToken });
    return res.data;
  },

  me: () => api<{ data: { user: ApiUser } }>('GET', '/auth/me').then((r) => r.data.user),

  updateMe: (patch: Partial<Pick<ApiUser, 'name' | 'email' | 'gender' | 'dob' | 'bloodGroup' | 'language'>>) =>
    api<{ data: { user: ApiUser } }>('PATCH', '/auth/me', patch).then((r) => r.data.user),

  /**
   * Revokes the refresh token on the server (best effort) and forgets it locally.
   * This device's push token goes with it, so notifications stop here too.
   */
  async logout() {
    const fcmToken = currentPushToken();
    const current = await loadSession();
    if (current) await api('POST', '/auth/logout', { refreshToken: current.refreshToken, ...(fcmToken ? { fcmToken } : {}) }).catch(() => {});
    stopPush();
    await saveSession(null);
  },

  hasSession: async () => Boolean(await loadSession()),
};

/** "+919876543210" → "9876543210" (the apps keep the 10-digit form). */
export const localPhone = (phone: string) => phone.replace(/^\+91/, '');
