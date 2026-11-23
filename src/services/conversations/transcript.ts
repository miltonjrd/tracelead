import { and, desc, eq, gte } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { contacts, conversations, type Client } from '../../db/schema.js';
import { localDateTime } from '../../lib/time.js';
import { conversationAudio, conversationDetail } from '../conversationView.js';
import type { ContentStore } from './contentStore.js';

/** A plain-text reading copy of the conversations whose last message is `since` or later, decrypted. */
export async function exportTranscript(
  db: Db,
  store: ContentStore | null,
  client: Client,
  since: number,
  saveAudio?: (conversationId: number, messageId: number, bytes: Buffer) => string,
): Promise<{ text: string; conversations: number }> {
  const list = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.clientId, client.id), gte(conversations.lastMessageAt, since)))
    .orderBy(desc(conversations.lastMessageAt));
  const stamp = (ts: number) => localDateTime(ts, client.timezone).slice(0, 16);
  const out: string[] = [];

  for (const c of list) {
    const contact = await db.query.contacts.findFirst({ where: and(eq(contacts.clientId, client.id), eq(contacts.phone, c.phone)) });
    out.push('='.repeat(72));
    out.push(`${contact?.name ?? c.phone} (${c.phone}) | origem: ${contact?.origem ?? 'sem contato'}${contact?.campanha ? ` | campanha: ${contact.campanha}` : ''} | status: ${contact?.status ?? '-'}`);
    out.push('='.repeat(72));
    // Pages hold the newest 200 messages; walk from the oldest page to the newest to print in time order.
    const pages = (await conversationDetail(db, store, client, c.id, 1))?.pages ?? 1;
    for (let p = pages; p >= 1; p--) {
      const d = await conversationDetail(db, store, client, c.id, p);
      for (const m of d?.messages ?? []) {
        const who = m.sender === 'loja' ? 'LOJA   ' : 'CLIENTE';
        const b = m.body;
        let text: string;
        switch (b.type) {
          case 'texto': text = b.text; break;
          case 'marcador': text = `[${b.kind}]${b.caption ? ` ${b.caption}` : ''}`; break;
          case 'audio': {
            text = `[áudio${b.seconds ? ` ${b.seconds}s` : ''}]`;
            if (b.playable && saveAudio && store) {
              const a = await conversationAudio(db, store, client, c.id, m.id);
              if (a && a !== 'ilegivel') text += ` -> ${saveAudio(c.id, m.id, a.bytes)}`;
            }
            break;
          }
          case 'revogado': text = `[${b.text.replace(/^\[|\]$/g, '')}]`; break;
          case 'ilegivel': text = '[conteúdo ilegível]'; break;
          case 'apagado': text = '[conteúdo apagado]'; break;
          case 'indisponivel': text = '[conteúdo indisponível]'; break;
          case 'sem_texto': text = '[texto não guardado]'; break;
        }
        out.push(`[${stamp(m.sentAt)}] ${who}: ${text}`);
      }
    }
    out.push('');
  }
  return { text: out.join('\n'), conversations: list.length };
}
