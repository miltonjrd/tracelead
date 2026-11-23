import { and, eq, inArray, lte } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { conversationMessages, conversations } from '../db/schema.js';
import type { ContentStore } from '../services/conversations/contentStore.js';

/** How long a conversation keeps its text and audio after its last message. Fixed in code on purpose (AD-002). */
export const RETENTION_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A `pendente` row older than this was left behind by a crash: its content write is never coming. */
const PENDING_GRACE_MS = 60 * 60 * 1000;

/**
 * Removes the text and audio of conversations whose last message is 60 days old or more,
 * clears rows stuck in `pendente`, and sweeps content that no longer has a message.
 * Times, kinds, senders and reading notes stay. Returns the summary for the job log.
 */
export async function runRetention(db: Db, store: ContentStore | null, now = Date.now()): Promise<string> {
  if (!store) return 'sem CONVERSATION_KEY: nada a apagar';
  const cutoff = now - RETENTION_DAYS * DAY_MS;
  let conversationsCleared = 0;
  let audios = 0;

  const old = await db.select({ id: conversations.id }).from(conversations).where(lte(conversations.lastMessageAt, cutoff));
  for (const { id } of old) {
    const rows = await db
      .select({ id: conversationMessages.id })
      .from(conversationMessages)
      .where(and(eq(conversationMessages.conversationId, id), inArray(conversationMessages.content, ['guardado', 'pendente', 'indisponivel', 'revogado'])));
    if (rows.length === 0) continue;
    const ids = rows.map((r) => r.id);
    audios += store.deleteMessages(ids).audios;
    await db.update(conversationMessages).set({ content: 'apagado' }).where(inArray(conversationMessages.id, ids));
    conversationsCleared++;
  }

  // A crash between the row and the content write leaves `pendente` behind; the content (if any) goes too.
  const stuck = await db
    .select({ id: conversationMessages.id })
    .from(conversationMessages)
    .where(and(eq(conversationMessages.content, 'pendente'), lte(conversationMessages.sentAt, now - PENDING_GRACE_MS)));
  if (stuck.length > 0) {
    const ids = stuck.map((r) => r.id);
    audios += store.deleteMessages(ids).audios;
    await db.update(conversationMessages).set({ content: 'indisponivel' }).where(inArray(conversationMessages.id, ids));
  }

  const existing = new Set((await db.select({ id: conversationMessages.id }).from(conversationMessages)).map((r) => r.id));
  const orphans = store.sweepOrphans(existing);
  audios += orphans.audios;

  return `${conversationsCleared} conversas e ${audios} áudios apagados, ${stuck.length} pendentes limpas, ${orphans.rows} conteúdos órfãos`;
}
