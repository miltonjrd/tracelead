// @jsxRuntime automatic
'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { toLogin } from '../../app/painel/use-contacts.js';
import { createAlerts, initialState, type AlertEnv, type AlertState, type Lead } from './alerts.js';

interface Alerts {
  state: AlertState;
  core: () => ReturnType<typeof createAlerts> | null;
}

/** Null for a store without the alert: nothing of it is drawn and nothing is asked. */
const Context = createContext<Alerts | null>(null);
export const useAlerts = () => useContext(Context);

function browserEnv(onChange: (state: AlertState) => void): AlertEnv {
  return {
    fetch: (url, init) => window.fetch(url, init),
    setInterval: (fn, ms) => window.setInterval(fn, ms),
    clearInterval: (timer) => window.clearInterval(timer as number),
    document,
    location: { assign: (url) => (url === '/login' ? toLogin() : window.location.assign(url)) },
    // Reading `localStorage` itself throws where storage is refused, so it is reached only inside the calls.
    storage: { getItem: (key) => window.localStorage.getItem(key), setItem: (key, value) => window.localStorage.setItem(key, value) },
    locks: navigator.locks,
    Notification: window.Notification as unknown as AlertEnv['Notification'],
    serviceWorker: navigator.serviceWorker as unknown as AlertEnv['serviceWorker'],
    AudioContext: window.AudioContext,
    focus: () => window.focus(),
    onChange,
  };
}

/** `initial` are the leads the server read, for the first paint; null for a store without the alert. */
export function AlertsProvider({ initial, children }: { initial: Lead[] | null; children: ReactNode }) {
  const enabled = initial !== null;
  const [state, setState] = useState(() => initialState(initial ?? []));
  const core = useRef<ReturnType<typeof createAlerts> | null>(null);
  const first = useRef(state);

  useEffect(() => {
    // Every screen registers it, as `public/app.js` does: it handles the click on a notification.
    navigator.serviceWorker?.register('/sw.js').catch(() => {});
    if (!enabled) return;
    const alerts = createAlerts(browserEnv(setState), first.current);
    core.current = alerts;
    void alerts.start();
    return () => alerts.stop();
  }, [enabled]);

  return <Context.Provider value={enabled ? { state, core: () => core.current } : null}>{children}</Context.Provider>;
}

/** On every screen, since the browser may hold the sound on any of them. */
export function SoundBlockedNote() {
  const alerts = useAlerts();
  if (!alerts) return null;
  return (
    <p className="flash flash-erro sound-blocked" data-alert-gesture="" role="status" hidden={!alerts.state.soundBlocked}>
      Toque na tela para liberar o som dos alertas.
    </p>
  );
}
