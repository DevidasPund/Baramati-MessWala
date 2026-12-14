import { useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '../services/api';

/**
 * Shared real-time attendance subscription hook powered by Server-Sent Events (SSE).
 * Only receives committed PostgreSQL attendance updates from the backend.
 */
export const useAttendanceRealtime = ({
  enabled = true,
  onAttendanceEvent,
  onPaymentEvent,
  onReconnect,
} = {}) => {
  const [status, setStatus] = useState(enabled ? 'connecting' : 'disconnected');
  const [lastEvent, setLastEvent] = useState(null);

  const onEventRef = useRef(onAttendanceEvent);
  const onPaymentRef = useRef(onPaymentEvent);
  const onReconnectRef = useRef(onReconnect);
  const hasConnectedOnceRef = useRef(false);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    onEventRef.current = onAttendanceEvent;
  }, [onAttendanceEvent]);

  useEffect(() => {
    onPaymentRef.current = onPaymentEvent;
  }, [onPaymentEvent]);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof EventSource === 'undefined') {
      setStatus('disconnected');
      return undefined;
    }

    const token = localStorage.getItem('messmate_token');
    if (!token) {
      setStatus('disconnected');
      return undefined;
    }

    setStatus('connecting');
    const streamUrl = `${getApiBaseUrl()}/attendance/stream?token=${encodeURIComponent(token)}`;
    const es = new EventSource(streamUrl);

    const handleConnected = () => {
      const isRecoveryReconnect = hasConnectedOnceRef.current;
      hasConnectedOnceRef.current = true;
      setStatus('live');
      if (isRecoveryReconnect && typeof onReconnectRef.current === 'function') {
        onReconnectRef.current();
      }
    };

    const handleAttendanceMessage = (rawEvent) => {
      try {
        const payload = JSON.parse(rawEvent.data);
        if (typeof payload?.seq === 'number' && payload.seq <= lastSeqRef.current) {
          return; // Deduplicate replayed sequence IDs
        }
        if (typeof payload?.seq === 'number') {
          lastSeqRef.current = payload.seq;
        }
        setLastEvent(payload);
        if (typeof onEventRef.current === 'function') {
          onEventRef.current(payload);
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const handlePaymentMessage = (rawEvent) => {
      try {
        const payload = JSON.parse(rawEvent.data);
        if (typeof payload?.seq === 'number' && payload.seq <= lastSeqRef.current) {
          return;
        }
        if (typeof payload?.seq === 'number') {
          lastSeqRef.current = payload.seq;
        }
        setLastEvent(payload);
        if (typeof onPaymentRef.current === 'function') {
          onPaymentRef.current(payload);
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    es.addEventListener('connected', handleConnected);
    es.addEventListener('ATTENDANCE_RECORDED', handleAttendanceMessage);
    es.addEventListener('ATTENDANCE_DELETED', handleAttendanceMessage);
    es.addEventListener('ATTENDANCE_BULK_SYNCED', handleAttendanceMessage);
    es.addEventListener('PAYMENT_RECORDED', handlePaymentMessage);

    es.onerror = () => {
      setStatus('reconnecting');
    };

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible' && typeof onReconnectRef.current === 'function') {
        onReconnectRef.current();
      }
    };

    window.addEventListener('online', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);

    return () => {
      es.removeEventListener('connected', handleConnected);
      es.removeEventListener('ATTENDANCE_RECORDED', handleAttendanceMessage);
      es.removeEventListener('ATTENDANCE_DELETED', handleAttendanceMessage);
      es.removeEventListener('ATTENDANCE_BULK_SYNCED', handleAttendanceMessage);
      es.removeEventListener('PAYMENT_RECORDED', handlePaymentMessage);
      es.close();
      window.removeEventListener('online', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      hasConnectedOnceRef.current = false;
    };
  }, [enabled]);

  return {
    realtimeStatus: status,
    isLive: status === 'live',
    lastEvent,
  };
};

export default useAttendanceRealtime;
