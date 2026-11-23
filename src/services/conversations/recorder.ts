import type { WAMessage } from 'baileys';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  conversationBlocks,
  conversationMessages,
  conversations,
  type Client,
  type Sender,
} from '../../db/schema.js';
import { classifyMessage } from './classify.js';

export interface RecorderLog {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

export interface RecorderDeps {
  db: Db;
  log: RecorderLog;
  now?: number;
}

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
 * Records who spoke and when in one 1:1 chat, once per WhatsApp message id. Never touches `contacts`.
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

  // One synchronous transaction: the block is checked in the same step that writes, so a "Limpar"
  // that lands between the checks above and this write cannot be missed.
  return db.transaction((tx) => {
    const blocked = tx
      .select({ phone: conversationBlocks.phone })
      .from(conversationBlocks)
      .where(and(eq(conversationBlocks.clientId, client.id), eq(conversationBlocks.phone, plus)))
      .get();
    if (blocked) return IGNORED;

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
    return { status: 'registrada', messageId: row.id, conversationId: conv.id } as const;
  });
}
