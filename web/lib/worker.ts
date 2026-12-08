import type { SystemConnection } from '../../src/services/adminSystemView.js';
import type { ConversationDto } from '../../src/services/conversationContent.js';
import type { SessionStatus } from '../../src/services/whatsappSessions.js';

export const WORKER_TIMEOUT_MS = 3000;
/** A backup or an ad spend sync takes as long as the job itself. */
export const JOB_TIMEOUT_MS = 120_000;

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

/** Asks for the store's connection state, or sends a command and gets the resulting state. `telefone` asks `conectar` for a pairing code. */
export async function askWorker(target: WorkerTarget, clientId: number, command?: WorkerCommand, telefone?: string): Promise<WorkerReply> {
  try {
    // The number goes only in the body: an address or a header can end up in a log.
    const res = await fetch(`${target.url}/internal/whatsapp/${clientId}${command ? `/${command}` : ''}`, {
      method: command ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${target.token}`, ...(telefone ? { 'content-type': 'application/json' } : {}) },
      body: telefone ? JSON.stringify({ telefone }) : undefined,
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

/** The answer of a command or reading about a store, with its body when it was carried out. */
async function fromWorker<T>(target: WorkerTarget, clientId: number, path: string, opts: { method?: 'POST'; body?: object; timeout?: number } = {}): Promise<{ kind: 'ok'; body: T } | { kind: 'notfound' | 'unavailable' }> {
  try {
    const res = await fetch(`${target.url}/internal/lojas/${clientId}/${path}`, {
      method: opts.method ?? 'GET',
      headers: { authorization: `Bearer ${target.token}`, ...(opts.body ? { 'content-type': 'application/json' } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(opts.timeout ?? WORKER_TIMEOUT_MS),
    });
    if (res.status === 404) return { kind: 'notfound' };
    return res.ok ? { kind: 'ok', body: (await res.json()) as T } : { kind: 'unavailable' };
  } catch {
    // Neither the error nor the body is logged: they may carry the token or the text of a chat.
    console.warn('API interna do WhatsApp não respondeu');
    return { kind: 'unavailable' };
  }
}

/** The connection state, its health reasons and whether content can be kept; null with no usable answer. */
export async function systemState(target: WorkerTarget, clientId: number): Promise<SystemConnection | null> {
  const reply = await fromWorker<SystemConnection>(target, clientId, 'sistema');
  return reply.kind === 'ok' ? reply.body : null;
}

/** One conversation with its text, which only the worker can open. */
export const readConversation = (target: WorkerTarget, clientId: number, conversationId: number, page: string | null) =>
  fromWorker<ConversationDto>(target, clientId, `conversas/${conversationId}${page === null ? '' : `?${new URLSearchParams({ pagina: page })}`}`);

/** "Limpar conversa" and "Ignorar contato" from the conversation. */
export async function endStoreConversation(target: WorkerTarget, clientId: number, conversationId: number, action: 'limpar' | 'ignorar'): Promise<StoreReply> {
  return (await fromWorker(target, clientId, `conversas/${conversationId}/${action}`, { method: 'POST' })).kind;
}

type Analysis = Awaited<ReturnType<typeof import('../../src/services/adminSystemView.js').saveAnalysisForm>>;

/** "Salvar" of the conversation analysis. */
export const saveStoreAnalysis = (target: WorkerTarget, clientId: number, campos: object, usuario: string) =>
  fromWorker<{ resultado: Analysis }>(target, clientId, 'analise', { method: 'POST', body: { campos, usuario } });

const runStoreJob = (job: 'backup' | 'gasto') => (target: WorkerTarget, clientId: number) =>
  fromWorker<{ concluido: boolean }>(target, clientId, job, { method: 'POST', timeout: JOB_TIMEOUT_MS });

/** "Fazer backup agora". */
export const backupStore = runStoreJob('backup');
/** "Sincronizar agora". */
export const syncStoreSpend = runStoreJob('gasto');
