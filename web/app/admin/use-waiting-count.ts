'use client';
import { useEffect, useState } from 'react';
import { toLogin } from '../painel/use-contacts.js';
import { setUnsaved } from './unsaved.js';

/** The interval of `public/alerts.js`. */
export const POLL_MS = 30_000;

/**
 * The number beside "Sem resposta", asked while the menu is open and silent: no sound, permission or
 * notification. `ask` is false where the screen itself brings the number.
 */
export function useWaitingCount(inicial: number, ask: boolean) {
  const [count, setCount] = useState(inicial);
  useEffect(() => {
    if (!ask) return;
    let gone = false;
    const poll = async () => {
      try {
        const res = await fetch('/admin/sem-resposta/estado', { cache: 'no-store', headers: { accept: 'application/json' } });
        // An expired session is redirected to the login page.
        if (res.status === 401 || (res.redirected && res.url.includes('/login'))) {
          setUnsaved(false);
          return toLogin();
        }
        if (!res.ok) return;
        const data = (await res.json()) as { count: number };
        if (!gone) setCount(data.count);
      } catch {
        // Offline: what is on screen stays, and the next cycle tries again.
      }
    };
    const seen = () => void (document.visibilityState === 'visible' && poll());
    void poll();
    const timer = window.setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', seen);
    return () => {
      gone = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [ask]);
  return [count, setCount] as const;
}
