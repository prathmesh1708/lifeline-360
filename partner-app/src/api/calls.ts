import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './client';

/**
 * In-app calling (/api/v1/calls). Lifeline rings this person's phone, and when
 * they answer it rings the other person on the booking. The conversation is an
 * ordinary phone call, and neither side sees the other's number.
 *
 * Same file in the User, Driver and Partner apps.
 */

export type CallTarget = {
  service: 'ambulance' | 'medicine' | 'medicine_order' | 'medicine_pickup' | 'nursing';
  /** Booking id; the delivery id for `medicine`, the order id for the other two. */
  bookingId: string;
};

type CallStatus = 'queued' | 'ringing' | 'connecting' | 'in_progress' | 'completed' | 'no_answer' | 'busy' | 'cancelled' | 'failed';

type Call = { id: string; status: CallStatus; simulated: boolean; durationSec: number; answeredAt: string | null };

const LIVE: CallStatus[] = ['queued', 'ringing', 'connecting', 'in_progress'];
const clock = (secs: number) => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

/** Places the call when the screen opens and follows it until it ends. */
export function useBookingCall(target: CallTarget | undefined, name: string) {
  const [call, setCall] = useState<Call | null>(null);
  const [error, setError] = useState(target ? '' : 'Calling is not available for this booking.');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const started = useRef(false);

  const start = useCallback(async () => {
    if (!target) return;
    setBusy(true);
    setError('');
    setCall(null);
    try {
      setCall((await api<{ data: Call }>('POST', '/calls', { service: target.service, bookingId: target.bookingId })).data);
    } catch (e: any) {
      setError(e?.message || 'The call could not be connected. Please try again.');
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.service, target?.bookingId]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, [start]);

  const live = Boolean(call && LIVE.includes(call.status));
  const id = call?.id;
  useEffect(() => {
    if (!live || !id) return;
    const poll = setInterval(() => {
      api<{ data: Call }>('GET', `/calls/${id}`)
        .then((r) => setCall((c) => (c?.id === id ? r.data : c)))
        .catch(() => {});
    }, 2000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [live, id]);

  /** Hangs up. False if it could not be ended from the app. */
  const end = useCallback(async () => {
    if (!id) return true;
    setBusy(true);
    try {
      setCall((await api<{ data: Call }>('POST', `/calls/${id}/end`)).data);
      return true;
    } catch (e: any) {
      setError(e?.message || 'Please hang up on your phone.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [id]);

  const status = (() => {
    if (error) return error;
    if (!call) return 'Placing your call…';
    if (call.simulated) return 'Test mode: no real call was placed';
    switch (call.status) {
      case 'queued':
      case 'ringing':
        return `Your phone is about to ring. Answer it and we will connect you to ${name}.`;
      case 'connecting':
        return `Ringing ${name}…`;
      case 'in_progress':
        return `On the line · ${clock(Math.max(0, Math.floor((now - Date.parse(call.answeredAt || '')) / 1000)) || 0)}`;
      case 'completed':
        return `Call ended · ${clock(call.durationSec)}`;
      case 'no_answer':
        return 'No answer';
      case 'busy':
        return 'The line is busy';
      case 'cancelled':
        return 'Call cancelled';
      default:
        return 'The call could not be connected';
    }
  })();

  return { status, live, busy, canRetry: Boolean(target) && !live && !busy, start, end };
}
