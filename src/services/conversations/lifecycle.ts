import { and, eq, inArray, ne } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { conversationBlocks, conversationMessages, conversations, leadWaitDismissals } from '../../db/schema.js';
import type { ContentStore, Removed } from './contentStore.js';

export interface LifecycleDeps {
  db: Db;
  /** Null when there is no CONVERSATION_KEY: then there is no content to remove. */
  store: ContentStore | null;
}

const NOTHING: Removed = { rows: 0, audios: 0 };
const plus = (phone: string) => `+${phone.replace(/\D/g, '')}`;

export async function isBlocked(db: Db, clientId: number, phone: string): Promise<boolean> {
  const row = db
    .select({ phone: conversationBlocks.phone })
    .from(conversationBlocks)
    .where(and(eq(conversationBlocks.clientId, clientId), eq(conversationBlocks.phone, plus(phone))))
    .get();
  return Boolean(row);
}

function messageIds(db: Db, conversationId: number): number[] {
  return db.select({ id: conversationMessages.id }).from(conversationMessages).where(eq(conversationMessages.conversationId, conversationId)).all().map((r) => r.id);
}

/**
 * "Limpar conversa": the text and audio go now, who spoke and when stay, and nothing more is recorded for the phone.
 * The block is written first: a message that arrives while this runs is dropped by the recorder.
 */
export async function clearConversation(deps: LifecycleDeps, clientId: number, phone: string): Promise<Removed> {
  const p = plus(phone);
  deps.db.insert(conversationBlocks).values({ clientId, phone: p, kind: 'limpa', createdAt: Date.now() }).onConflictDoNothing().run();
  const conv = deps.db.select().from(conversations).where(and(eq(conversations.clientId, clientId), eq(conversations.phone, p))).get();
  if (!conv) return NOTHING;
  const removed = deps.store?.deleteMessages(messageIds(deps.db, conv.id)) ?? NOTHING;
  deps.db
    .update(conversationMessages)
    .set({ content: 'apagado' })
    .where(and(eq(conversationMessages.conversationId, conv.id), ne(conversationMessages.content, 'nenhum')))
    .run();
  return removed;
}

/**
 * "Ignorar contato": everything of the conversation goes (messages, times, reading note) and the phone is blocked.
 * A phone that was only cleared becomes ignored.
 */
export async function ignoreContact(deps: LifecycleDeps, clientId: number, phone: string): Promise<Removed> {
  const p = plus(phone);
  deps.db
    .insert(conversationBlocks)
    .values({ clientId, phone: p, kind: 'ignorada', createdAt: Date.now() })
    .onConflictDoUpdate({ target: [conversationBlocks.clientId, conversationBlocks.phone], set: { kind: 'ignorada' } })
    .run();
  deps.db.delete(leadWaitDismissals).where(and(eq(leadWaitDismissals.clientId, clientId), eq(leadWaitDismissals.phone, p))).run();
  const conv = deps.db.select().from(conversations).where(and(eq(conversations.clientId, clientId), eq(conversations.phone, p))).get();
  if (!conv) return NOTHING;
  const removed = deps.store?.deleteMessages(messageIds(deps.db, conv.id)) ?? NOTHING;
  // Messages, reading note, objections and criteria go with the conversation (ON DELETE CASCADE).
  deps.db.delete(conversations).where(eq(conversations.id, conv.id)).run();
  return removed;
}

/** All text and audio of one store (when the admin takes it out of "Conteúdo"); times and notes stay. */
export async function wipeClientContent(deps: LifecycleDeps, clientId: number): Promise<Removed> {
  const removed = deps.store?.deleteClient(clientId) ?? NOTHING;
  deps.db
    .update(conversationMessages)
    .set({ content: 'apagado' })
    .where(and(eq(conversationMessages.clientId, clientId), inArray(conversationMessages.content, ['guardado', 'pendente', 'indisponivel', 'revogado'])))
    .run();
  return removed;
}
