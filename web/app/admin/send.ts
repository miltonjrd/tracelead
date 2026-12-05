'use client';
import { toLogin } from '../painel/use-contacts.js';
import { setUnsaved } from './unsaved.js';

export interface Reply {
  /** 0 when no answer came back. */
  status: number;
  body: any;
}

/** One write on `/admin/api/`. Null when the session is gone and the screen is on its way to the login. */
export async function send(path: string, body: object = {}): Promise<Reply | null> {
  try {
    const res = await fetch(`/admin/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status === 401) {
      // With no session nothing can be saved: the way to the login is not held.
      setUnsaved(false);
      toLogin();
      return null;
    }
    return { status: res.status, body: await res.json() };
  } catch {
    return { status: 0, body: {} };
  }
}
