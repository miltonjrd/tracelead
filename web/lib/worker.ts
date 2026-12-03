import type { SessionStatus } from '../../src/services/whatsappSessions.js';

export const WORKER_TIMEOUT_MS = 3000;

export type WorkerReply =
  | { kind: 'ok'; status: SessionStatus; lastEventAt: number | undefined }
  /** The worker refused to connect; `message` is meant for the store. */
  | { kind: 'limit'; message: string }
  /** No usable answer: nothing is known about the connection. */
  | { kind: 'unavailable' };

export interface WorkerTarget {
  url: string;
  token: string;
}

export type WorkerCommand = 'conectar' | 'desconectar';

/** Asks for the store's connection state, or sends a command and gets the resulting state. */
export async function askWorker(target: WorkerTarget, clientId: number, command?: WorkerCommand): Promise<WorkerReply> {
  try {
    const res = await fetch(`${target.url}/internal/whatsapp/${clientId}${command ? `/${command}` : ''}`, {
      method: command ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${target.token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(WORKER_TIMEOUT_MS),
    });
    const body = (await res.json()) as { status?: SessionStatus; lastEventAt?: number | null; error?: string };
    if (res.status === 409 && body.error) return { kind: 'limit', message: body.error };
    if (!res.ok || !body.status) return { kind: 'unavailable' };
    return { kind: 'ok', status: body.status, lastEventAt: body.lastEventAt ?? undefined };
  } catch {
    // The error can carry the request, token included, so it is not logged.
    console.warn('API interna do WhatsApp não respondeu');
    return { kind: 'unavailable' };
  }
}

/** What became of a command about a store: done, nothing by that name, or no usable answer. */
export type StoreReply = 'ok' | 'notfound' | 'unavailable';

async function tellWorker(target: WorkerTarget, clientId: number, command: string, body?: object): Promise<StoreReply> {
  try {
    const res = await fetch(`${target.url}/internal/lojas/${clientId}/${command}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${target.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(WORKER_TIMEOUT_MS),
    });
    if (res.status === 404) return 'notfound';
    return res.ok && ((await res.json()) as { ok?: boolean }).ok ? 'ok' : 'unavailable';
  } catch {
    console.warn('API interna do WhatsApp não respondeu');
    return 'unavailable';
  }
}

/** Closes a deactivated store's WhatsApp connection, keeping its login. */
export const pauseStore = (target: WorkerTarget, clientId: number) => tellWorker(target, clientId, 'pausar');

/** Reopens a reactivated store's saved WhatsApp login, if it has one. */
export const resumeStore = (target: WorkerTarget, clientId: number) => tellWorker(target, clientId, 'retomar');

/** "Ignorar contato": erases what was recorded of the chat and blocks the number. */
export const ignoreStoreContact = (target: WorkerTarget, clientId: number, contactId: number) =>
  tellWorker(target, clientId, 'ignorar', { contatoId: contactId });
