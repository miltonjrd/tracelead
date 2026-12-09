import { WAMessageStubType, type WAMessage } from 'baileys';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  conversationBlocks,
  conversationMessages,
  contacts,
  conversations,
  type Client,
  type Sender,
} from '../../db/schema.js';
import { classifyMessage, type Classified } from './classify.js';
import type { ContentStore } from './contentStore.js';

export interface RecorderLog {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

/** Present only where the text and audio of "Conteúdo" stores can be kept; `store` is null when there is no usable key. */
export interface ContentDeps {
  store: ContentStore | null;
  downloadAudio?: (m: WAMessage) => Promise<Buffer>;
  audioTimeoutMs?: number;
  /** One-off recovery of a chat's past (CONVERSATION_BACKFILL_*); absent means never. */
  backfill?: BackfillWindow;
}

/** Local dates "AAAA-MM-DD", both included, read in the timezone of each store. */
export interface BackfillWindow {
  from: string;
  until: string;
}

export interface RecorderDeps {
  db: Db;
  log: RecorderLog;
  now?: number;
  content?: ContentDeps;
}

export const AUDIO_TIMEOUT_MS = 20_000;

export interface RecordContext {
  /** True for a message the store wrote. */
  fromMe: boolean;
  /** True when the message carries a click ref: it counts even from a chat that is older than TraceLead. */
  hasRef: boolean;
  /** Whether this chat already existed before TraceLead saw it (resolved lazily: it may ask the phone). */
  oldChat: () => Promise<boolean>;
}

export type Recorded = { status: 'ignorada' } | { status: 'registrada'; messageId: number; conversationId: number };

const IGNORED: Recorded = { status: 'ignorada' };

/**
 * Records who spoke and when in one 1:1 chat, once per WhatsApp message id. Never writes to `contacts`;
 * it only reads the contact, to stop following one already marked "vendeu" or "não comprou".
 * `phone` is the digits only; the stored phone is `+digits`, like contacts.
 */
export async function recordMessage(deps: RecorderDeps, client: Client, m: WAMessage, phone: string, ctx: RecordContext): Promise<Recorded> {
  const { db } = deps;
  if (client.conversationMode === 'off') return IGNORED;
  const waId = m.key.id;
  if (!waId) return IGNORED;
  const classified = classifyMessage(m);
  if (classified.skip) return IGNORED;

  const plus = `+${phone.replace(/\D/g, '')}`;
  const sender: Sender = ctx.fromMe ? 'loja' : 'cliente';
  const ts = Number(m.messageTimestamp) * 1000;
  const sentAt = Number.isFinite(ts) && ts > 0 ? ts : (deps.now ?? Date.now());

  const known = await db.query.conversationMessages.findFirst({
    columns: { id: true },
    where: and(eq(conversationMessages.clientId, client.id), eq(conversationMessages.waId, waId)),
  });
  if (known) return IGNORED;

  const existing = await db.query.conversations.findFirst({
    columns: { id: true },
    where: and(eq(conversations.clientId, client.id), eq(conversations.phone, plus)),
  });
  // A chat TraceLead already follows is not old. A message with a ref skips the question too.
  if (!existing && !(sender === 'cliente' && ctx.hasRef) && (await ctx.oldChat())) return IGNORED;

  // Text, captions and audio of a "Conteúdo" store are kept; the row says so before the content is written.
  const wantsContent =
    client.conversationMode === 'content' && deps.content !== undefined && (classified.text !== null || classified.kind === 'audio');
  const initial = !wantsContent ? 'nenhum' : deps.content!.store ? 'pendente' : 'indisponivel';

  // One synchronous transaction: the block is checked in the same step that writes, so a "Limpar"
  // that lands between the checks above and this write cannot be missed.
  const recorded = db.transaction((tx) => {
    const blocked = tx
      .select({ phone: conversationBlocks.phone })
      .from(conversationBlocks)
      .where(and(eq(conversationBlocks.clientId, client.id), eq(conversationBlocks.phone, plus)))
      .get();
    if (blocked) return IGNORED;

    // A contact marked "vendeu" or "não comprou" is no longer followed; messages dated before the mark still count.
    const contact = tx
      .select({ status: contacts.status, statusAt: contacts.statusAt })
      .from(contacts)
      .where(and(eq(contacts.clientId, client.id), eq(contacts.phone, plus)))
      .get();
    if (contact && contact.status !== 'aberto' && sentAt > contact.statusAt) return IGNORED;

    let conv = tx
      .select()
      .from(conversations)
      .where(and(eq(conversations.clientId, client.id), eq(conversations.phone, plus)))
      .get();
    if (!conv) {
      conv = tx
        .insert(conversations)
        .values({
          clientId: client.id,
          phone: plus,
          startedBy: sender,
          startedAt: sentAt,
          firstClientAt: sender === 'cliente' ? sentAt : null,
          lastMessageAt: sentAt,
          lastSender: sender,
        })
        .returning()
        .get();
    }

    const row = tx
      .insert(conversationMessages)
      .values({
        conversationId: conv.id,
        clientId: client.id,
        waId,
        sender,
        sentAt,
        kind: classified.kind,
        audioSeconds: classified.audioSeconds,
        content: initial,
      })
      .onConflictDoNothing()
      .returning({ id: conversationMessages.id })
      .get();
    if (!row) return IGNORED;

    // Messages can arrive out of order (offline queue): the aggregates follow the message dates, not the arrival.
    const newest = sentAt >= conv.lastMessageAt;
    tx.update(conversations)
      .set({
        startedAt: Math.min(conv.startedAt, sentAt),
        startedBy: sentAt < conv.startedAt ? sender : conv.startedBy,
        firstClientAt: sender === 'cliente' ? Math.min(conv.firstClientAt ?? sentAt, sentAt) : conv.firstClientAt,
        lastMessageAt: newest ? sentAt : conv.lastMessageAt,
        lastSender: newest ? sender : conv.lastSender,
      })
      .where(eq(conversations.id, conv.id))
      .run();
    return { status: 'registrada', messageId: row.id, conversationId: conv.id } as Recorded;
  });

  if (recorded.status === 'registrada' && initial === 'pendente') {
    await storeContent(deps, client, m, classified, recorded.messageId, plus);
  } else if (recorded.status === 'registrada' && initial === 'indisponivel') {
    deps.log.warn({ clientId: client.id, reason: 'sem-chave' }, 'conversas: conteúdo não guardado, falta a CONVERSATION_KEY');
  }
  return recorded;
}

/**
 * A `messages.update` from Baileys, narrowed to what edits and deletes carry:
 * an edit has `update.message.editedMessage.message`; a "delete for everyone" has `messageStubType` REVOKE.
 * `key.id` is the id of the original message in both cases.
 */
export interface MessageUpdate {
  key: { id?: string | null; remoteJid?: string | null; fromMe?: boolean | null };
  update: { status?: number | null; messageStubType?: number | null; message?: { editedMessage?: { message?: unknown } | null } | null };
}

export const REVOKE_STUB_TYPE = WAMessageStubType.REVOKE;
export const REVOKED_TEXT = '[apagada pelo remetente]';

async function findMessage(deps: RecorderDeps, client: Client, waId: string) {
  return deps.db.query.conversationMessages.findFirst({
    where: and(eq(conversationMessages.clientId, client.id), eq(conversationMessages.waId, waId)),
  });
}

/** An edited text replaces the stored one. Only a "Conteúdo" store that already holds that message's text changes. */
export async function applyEdit(deps: RecorderDeps, client: Client, waId: string, edited: unknown): Promise<boolean> {
  const store = deps.content?.store;
  if (!store || client.conversationMode !== 'content') return false;
  const row = await findMessage(deps, client, waId);
  if (!row || row.content !== 'guardado') return false;
  const probe = { key: { id: waId }, message: edited } as WAMessage;
  const next = classifyMessage(probe);
  if (next.skip || next.text === null) return false;
  try {
    store.putText(client.id, row.id, next.text);
    return true;
  } catch (err) {
    deps.log.warn({ clientId: client.id, messageId: row.id, error: err instanceof Error ? err.name : 'erro' }, 'conversas: edição não guardada');
    return false;
  }
}

/** "Delete for everyone": the text becomes a marker, the audio is removed and the row is `revogado`. */
export async function applyRevoke(deps: RecorderDeps, client: Client, waId: string): Promise<boolean> {
  if (client.conversationMode === 'off') return false;
  const row = await findMessage(deps, client, waId);
  // Content already wiped by "Limpar" stays as it is: nothing more is kept for that chat.
  if (!row || row.content === 'revogado' || row.content === 'apagado') return false;
  const store = deps.content?.store;
  if (store && client.conversationMode === 'content') {
    try {
      store.deleteMessages([row.id]);
      store.putText(client.id, row.id, REVOKED_TEXT);
    } catch (err) {
      deps.log.warn({ clientId: client.id, messageId: row.id, error: err instanceof Error ? err.name : 'erro' }, 'conversas: apagar não concluído');
    }
  }
  await deps.db.update(conversationMessages).set({ content: 'revogado' }).where(eq(conversationMessages.id, row.id));
  return true;
}

// Baileys `proto.WebMessageInfo.Status`: DELIVERY_ACK 3, READ 4, PLAYED 5 (a voice note the lead listened to).
const STATUS_DELIVERED = 3;
const STATUS_READ = 4;

/**
 * Delivery and read receipts of a message the store sent. Only moves forward: a late "delivered" never
 * erases a "read", and a "read" also marks the message as delivered.
 */
export async function applyReceipt(deps: RecorderDeps, client: Client, waId: string, status: number): Promise<boolean> {
  if (status < STATUS_DELIVERED) return false;
  const row = await findMessage(deps, client, waId);
  if (!row || row.sender !== 'loja') return false;
  const at = deps.now ?? Date.now();
  const read = status >= STATUS_READ;
  const set: { deliveredAt?: number; readAt?: number } = {};
  if (row.deliveredAt === null) set.deliveredAt = at;
  if (read && row.readAt === null) set.readAt = at;
  if (Object.keys(set).length === 0) return false;
  await deps.db.update(conversationMessages).set(set).where(eq(conversationMessages.id, row.id));
  return true;
}

/** Routes one `messages.update` entry to `applyEdit`, `applyRevoke` or `applyReceipt`; anything else is ignored. */
export async function applyMessageUpdate(deps: RecorderDeps, client: Client, u: MessageUpdate): Promise<boolean> {
  const waId = u.key.id;
  if (!waId) return false;
  if (u.update.messageStubType === REVOKE_STUB_TYPE) return applyRevoke(deps, client, waId);
  const edited = u.update.message?.editedMessage?.message;
  if (edited) return applyEdit(deps, client, waId, edited);
  if (u.key.fromMe && typeof u.update.status === 'number') return applyReceipt(deps, client, waId, u.update.status);
  return false;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('tempo esgotado')), ms);
    timer.unref();
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Writes the text and audio of one message, then marks it `guardado`; any failure marks it `indisponivel`, never throws. */
async function storeContent(deps: RecorderDeps, client: Client, m: WAMessage, classified: Exclude<Classified, { skip: true }>, messageId: number, phone: string) {
  const { store, downloadAudio, audioTimeoutMs } = deps.content!;
  let state: 'guardado' | 'indisponivel' = 'guardado';
  try {
    if (classified.text !== null) store!.putText(client.id, messageId, classified.text);
    if (classified.kind === 'audio') {
      if (!downloadAudio) throw new Error('download de áudio indisponível');
      store!.putAudio(client.id, messageId, await withTimeout(downloadAudio(m), audioTimeoutMs ?? AUDIO_TIMEOUT_MS));
    }
  } catch (err) {
    state = 'indisponivel';
    // Only the kind of failure is logged, never anything from the message.
    deps.log.warn({ clientId: client.id, messageId, reason: 'conteudo-indisponivel', error: err instanceof Error ? err.name : 'erro' }, 'conversas: conteúdo não guardado');
    try {
      store!.deleteMessages([messageId]);
    } catch {
      /* the row is already marked unavailable; the retention sweep removes leftovers */
    }
  }
  // The audio download can take a while: if "Limpar" or "Ignorar" ran in the meantime, nothing may stay behind.
  const blocked = deps.db
    .select({ phone: conversationBlocks.phone })
    .from(conversationBlocks)
    .where(and(eq(conversationBlocks.clientId, client.id), eq(conversationBlocks.phone, phone)))
    .get();
  if (blocked) {
    try {
      store!.deleteMessages([messageId]);
    } catch {
      /* the retention sweep removes leftovers */
    }
    await deps.db.update(conversationMessages).set({ content: 'apagado' }).where(eq(conversationMessages.id, messageId));
    return;
  }
  await deps.db.update(conversationMessages).set({ content: state }).where(eq(conversationMessages.id, messageId));
}
