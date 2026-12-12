import { api } from './client';

/** Inbox and support for whoever is signed in (/api/v1/me, Phase 10). Same file shape in all three apps. */

export type ServerNotice = { id: string; title: string; body: string; service: string; ref?: { type: string; id: string }; read: boolean; createdAt: string };
export type TicketMessage = { from: 'customer' | 'staff'; name?: string; text: string; at: string };
export type Ticket = {
  id: string;
  code: string;
  category: string;
  subject: string;
  booking: { service: string; id: string; code?: string } | null;
  status: 'open' | 'waiting_customer' | 'resolved' | 'closed';
  messages: TicketMessage[];
  unread: boolean;
  rating: number | null;
  lastMessageAt: string;
};

export const meApi = {
  notifications: () => api<{ data: ServerNotice[]; meta: { unread: number } }>('GET', '/me/notifications'),
  markRead: (ids?: string[]) => api('POST', '/me/notifications/read', ids ? { ids } : {}),
  registerDevice: (fcmToken: string, platform: 'android' | 'ios' | 'web', appVersion?: string) => api('POST', '/me/devices', { fcmToken, platform, appVersion }),
  tickets: () => api<{ data: Ticket[] }>('GET', '/me/support/tickets').then((r) => r.data),
  ticket: (id: string) => api<{ data: Ticket }>('GET', `/me/support/tickets/${id}`).then((r) => r.data),
  createTicket: (body: { category: string; subject: string; message: string; booking?: { service: string; id: string; code?: string } }) =>
    api<{ data: Ticket }>('POST', '/me/support/tickets', body).then((r) => r.data),
  reply: (id: string, message: string) => api<{ data: Ticket }>('POST', `/me/support/tickets/${id}/reply`, { message }).then((r) => r.data),
  rate: (id: string, rating: number) => api<{ data: Ticket }>('POST', `/me/support/tickets/${id}/rate`, { rating }).then((r) => r.data),
};

export const TICKET_STATUS: Record<Ticket['status'], string> = { open: 'Waiting for support', waiting_customer: 'Support replied', resolved: 'Resolved', closed: 'Closed' };
