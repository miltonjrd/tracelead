import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contacts, conversationMessages, conversations, funnelStages, sales, type Client, type MESSAGE_KINDS, type Origem } from '../db/schema.js';
import { UNREADABLE, type ContentStore } from './conversations/contentStore.js';
import { REVOKED_TEXT } from './conversations/recorder.js';

export const MESSAGES_PER_PAGE = 200;

export type MessageBody =
  | { type: 'texto'; text: string }
  /** A media message: only its kind and caption were ever kept. */
  | { type: 'marcador'; kind: (typeof MESSAGE_KINDS)[number]; caption: string | null }
  | { type: 'audio'; seconds: number | null; playable: boolean }
  | { type: 'ilegivel' }
  | { type: 'apagado' }
  | { type: 'revogado'; text: string }
  | { type: 'indisponivel' }
  /** Text that was never kept because the store did not record content when it arrived. */
  | { type: 'sem_texto' };

export interface DetailMessage {
  id: number;
  sender: 'cliente' | 'loja';
  sentAt: number;
  /** Only for messages the store sent: when the lead's phone got it and when the lead read it. */
  deliveredAt: number | null;
  readAt: number | null;
  body: MessageBody;
}

export interface ConversationDetail {
  id: number;
  phone: string;
  startedBy: 'cliente' | 'loja';
  contact: {
    name: string | null;
    origem: Origem;
    campanha: string | null;
    stage: string | null;
    status: 'aberto' | 'vendeu' | 'nao_comprou';
    saleCents: number | null;
  } | null;
  /** In time order inside the page; page 1 holds the newest messages. */
  messages: DetailMessage[];
  page: number;
  pages: number;
  total: number;
  /** True when the text and audio of this conversation are gone (retention or "Limpar"). */
  contentCleared: boolean;
}

/** One conversation with its timeline and the context of its contact, or null when it is not this store's. */
export async function conversationDetail(db: Db, store: ContentStore | null, client: Client, conversationId: number, page = 1): Promise<ConversationDetail | null> {
  const conv = await db.query.conversations.findFirst({ where: and(eq(conversations.id, conversationId), eq(conversations.clientId, client.id)) });
  if (!conv) return null;

  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(conversationMessages).where(eq(conversationMessages.conversationId, conv.id));
  const pages = Math.max(1, Math.ceil(n / MESSAGES_PER_PAGE));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const rows = await db
    .select()
    .from(conversationMessages)
    .where(eq(conversationMessages.conversationId, conv.id))
    .orderBy(desc(conversationMessages.sentAt), desc(conversationMessages.id))
    .limit(MESSAGES_PER_PAGE)
    .offset((p - 1) * MESSAGES_PER_PAGE);
  rows.reverse();

  const [states] = await db
    .select({ cleared: sql<number>`sum(case when ${conversationMessages.content} = 'apagado' then 1 else 0 end)`, kept: sql<number>`sum(case when ${conversationMessages.content} = 'guardado' then 1 else 0 end)` })
    .from(conversationMessages)
    .where(eq(conversationMessages.conversationId, conv.id));

  const messages: DetailMessage[] = rows.map((m) => {
    const base = { id: m.id, sender: m.sender, sentAt: m.sentAt, deliveredAt: m.deliveredAt, readAt: m.readAt };
    const media = m.kind !== 'texto' && m.kind !== 'audio';
    switch (m.content) {
      case 'apagado':
        return { ...base, body: { type: 'apagado' } };
      case 'revogado':
        return { ...base, body: { type: 'revogado', text: REVOKED_TEXT } };
      case 'indisponivel':
      case 'pendente':
        return { ...base, body: media ? { type: 'marcador', kind: m.kind, caption: null } : { type: 'indisponivel' } };
      case 'nenhum':
        if (m.kind === 'audio') return { ...base, body: { type: 'audio', seconds: m.audioSeconds, playable: false } };
        return { ...base, body: media ? { type: 'marcador', kind: m.kind, caption: null } : { type: 'sem_texto' } };
      case 'guardado': {
        if (m.kind === 'audio') {
          const audio = store?.getAudio(client.id, m.id);
          if (audio === UNREADABLE) return { ...base, body: { type: 'ilegivel' } };
          return { ...base, body: audio ? { type: 'audio', seconds: m.audioSeconds, playable: true } : { type: 'indisponivel' } };
        }
        const text = store?.getText(m.id);
        if (text === UNREADABLE) return { ...base, body: { type: 'ilegivel' } };
        if (text === null || text === undefined) return { ...base, body: { type: 'indisponivel' } };
        return { ...base, body: media ? { type: 'marcador', kind: m.kind, caption: text } : { type: 'texto', text } };
      }
    }
  });

  let contact: ConversationDetail['contact'] = null;
  const c = await db.query.contacts.findFirst({ where: and(eq(contacts.clientId, client.id), eq(contacts.phone, conv.phone)) });
  if (c) {
    const stage = c.stageId ? await db.query.funnelStages.findFirst({ where: eq(funnelStages.id, c.stageId) }) : undefined;
    const [sale] = await db.select().from(sales).where(eq(sales.contactId, c.id)).orderBy(desc(sales.soldAt)).limit(1);
    contact = { name: c.name, origem: c.origem, campanha: c.campanha, stage: stage?.name ?? null, status: c.status, saleCents: sale?.valorCentavos ?? null };
  }

  return {
    id: conv.id,
    phone: conv.phone,
    startedBy: conv.startedBy,
    contact,
    messages,
    page: p,
    pages,
    total: n,
    contentCleared: Number(states?.cleared ?? 0) > 0 && Number(states?.kept ?? 0) === 0,
  };
}

/** The decrypted audio of one message of this store, 'ilegivel' when the key cannot open it, null when there is none. */
export async function conversationAudio(db: Db, store: ContentStore | null, client: Client, conversationId: number, messageId: number): Promise<{ bytes: Buffer; mime: string } | typeof UNREADABLE | null> {
  if (!store) return null;
  const msg = await db.query.conversationMessages.findFirst({
    where: and(eq(conversationMessages.id, messageId), eq(conversationMessages.conversationId, conversationId), eq(conversationMessages.clientId, client.id)),
  });
  if (!msg || msg.kind !== 'audio' || msg.content !== 'guardado') return null;
  const audio = store.getAudio(client.id, msg.id);
  if (audio === UNREADABLE) return UNREADABLE;
  // WhatsApp voice notes and audio files are Opus in an Ogg container.
  return audio ? { bytes: audio, mime: 'audio/ogg' } : null;
}
