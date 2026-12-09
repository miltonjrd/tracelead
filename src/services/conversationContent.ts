// One conversation with its text and audio, and the two buttons that erase it. Only where the content
// store is open: the worker. The Next app imports no more than the types of this file.
import type { Db } from '../db/client.js';
import type { Client } from '../db/schema.js';
import { formatMoney, formatPhone } from '../lib/format.js';
import { CONFIRMATIONS, KIND_LABEL, ORIGEM_LABEL, STATUS_LABEL } from '../views/labels.js';
import { dateTime, type LojaDto } from './adminView.js';
import { findConversation, NOTE_MESSAGES, noteForm, type NoteFormDto } from './conversationScreens.js';
import { conversationDetail, type MessageBody } from './conversationView.js';
import type { ContentStore } from './conversations/contentStore.js';
import { clearConversation, ignoreContact } from './conversations/lifecycle.js';

const loja = (c: Client): LojaDto => ({ id: c.id, nome: c.name });

export type MessageBodyDto =
  | { tipo: 'texto'; texto: string }
  /** A media message: "[Imagem] legenda". */
  | { tipo: 'marcador'; rotulo: string; legenda: string | null }
  /** `src` is served by Fastify, with `Range`. */
  | { tipo: 'audio'; src: string; segundos: number | null }
  /** A sentence in place of the content, shown in italics. */
  | { tipo: 'aviso'; texto: string };

export interface ConversationDto {
  loja: LojaDto;
  id: number;
  titulo: string;
  conteudo: boolean;
  /** True: "Conteúdo apagado. Os horários e os remetentes continuam." */
  apagado: boolean;
  /** In time order inside the page; page 1 holds the newest messages. */
  mensagens: { id: number; remetente: 'loja' | 'cliente'; quem: 'Loja' | 'Cliente'; quando: string; corpo: MessageBodyDto; leitura: string | null }[];
  pagina: number;
  paginas: number;
  total: string;
  telefone: string;
  contato: null | { origem: string; campanha: string; etapa: string; status: string; venda: string };
  /** What the "Contato" card says when `contato` is null. */
  semContato: string | null;
  ficha: NoteFormDto;
  confirmar: { limpar: string; ignorar: string };
}

function bodyDto(body: MessageBody, src: string): MessageBodyDto {
  const notice = (texto: string): MessageBodyDto => ({ tipo: 'aviso', texto });
  switch (body.type) {
    case 'texto':
      return { tipo: 'texto', texto: body.text };
    case 'marcador':
      return { tipo: 'marcador', rotulo: `[${KIND_LABEL[body.kind]}]`, legenda: body.caption };
    case 'audio':
      return body.playable ? { tipo: 'audio', src, segundos: body.seconds || null } : notice(`[Áudio${body.seconds ? `, ${body.seconds} s` : ''}]`);
    case 'ilegivel':
      return notice('Conteúdo ilegível');
    case 'apagado':
      return notice('Conteúdo apagado');
    case 'revogado':
      return notice(body.text);
    case 'indisponivel':
      return notice('Conteúdo indisponível');
    case 'sem_texto':
      return notice('[Texto não guardado]');
  }
}

/** Null when the conversation is not this store's. */
export async function conversationScreen(db: Db, store: ContentStore | null, client: Client, id: string | number, page: unknown = 1): Promise<ConversationDto | null> {
  const conv = await findConversation(db, client, id);
  if (!conv) return null;
  const d = await conversationDetail(db, store, client, conv.id, Math.floor(Number(page)) || 1);
  if (!d) return null;
  const c = d.contact;
  const phone = formatPhone(d.phone);
  const s = d.total === 1 ? '' : 's';
  return {
    loja: loja(client),
    id: d.id,
    titulo: c?.name ?? phone,
    conteudo: client.conversationMode === 'content',
    apagado: d.contentCleared,
    mensagens: d.messages.map((m) => ({
      id: m.id,
      remetente: m.sender,
      quem: m.sender === 'loja' ? 'Loja' : 'Cliente',
      quando: dateTime(m.sentAt, client),
      leitura: m.sender !== 'loja' ? null : m.readAt !== null ? `✓✓ Lida em ${dateTime(m.readAt, client)}` : m.deliveredAt !== null ? `✓✓ Entregue em ${dateTime(m.deliveredAt, client)}` : null,
      corpo: bodyDto(m.body, `/admin/c/${client.id}/conversas/${d.id}/audio/${m.id}`),
    })),
    pagina: d.page,
    paginas: d.pages,
    total: `${d.total} mensagen${s} registrada${s}. Página ${d.page} de ${d.pages}.`,
    telefone: phone,
    contato: c
      ? {
          origem: ORIGEM_LABEL[c.origem],
          campanha: c.campanha ?? '—',
          etapa: c.stage ?? '—',
          status: STATUS_LABEL[c.status],
          venda: c.saleCents !== null ? formatMoney(c.saleCents, client.currency) : '—',
        }
      : null,
    semContato: c ? null : `Sem contato: ${d.startedBy === 'loja' ? 'a loja chamou e o número não virou lead.' : 'ainda não há contato para este número.'}`,
    ficha: await noteForm(db, client, d.id),
    confirmar: CONFIRMATIONS,
  };
}

/** "Limpar conversa" and "Ignorar contato". Null when the conversation is not this store's. */
export async function endConversation(db: Db, store: ContentStore | null, client: Client, id: string | number, action: 'limpar' | 'ignorar') {
  const conv = await findConversation(db, client, id);
  if (!conv) return null;
  await (action === 'limpar' ? clearConversation : ignoreContact)({ db, store }, client.id, conv.phone);
  const chave = action === 'limpar' ? ('limpa' as const) : ('ignorada' as const);
  return { chave, mensagem: NOTE_MESSAGES[chave] };
}
