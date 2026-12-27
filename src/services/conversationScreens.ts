// What "Conversas" and the reading of one conversation show, and what their forms and buttons do, for both
// servers. What needs the chat text is in `conversationContent.ts`: nothing here reaches the content store.
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { conversations, LEAD_QUALITIES, ORIGENS, type Client, type LeadQuality, type Rating, type ReadingOption } from '../db/schema.js';
import { formatPhone } from '../lib/format.js';
import { addDays, fromLocal, isIsoDate, localDate } from '../lib/time.js';
import { ORIGEM_LABEL, QUALITY_LABEL, RATING_LABEL, SITUATION_LABEL, STATUS_LABEL } from '../views/labels.js';
import { dateTime, type LojaDto } from './adminView.js';
import { conversationsByIds, drawConversations, listConversations, SITUATIONS, SORT_KEYS, type ConversationFilters, type ConversationRow, type Situation, type Sort, type SortKey } from './conversationList.js';
import { conversationHasSale, listOptions, loadNote, OBSERVATION_MAX, saveNote, type NoteInput } from './readingNotes.js';
import { periodShortcuts, type Shortcut } from './panelView.js';
import { formatScore } from './readingScore.js';

const loja = (c: Client): LojaDto => ({ id: c.id, nome: c.name });

export const NOTE_MESSAGES = {
  fichaSalva: 'Ficha salva.',
  limpa: 'Conversa limpa: o texto e os áudios foram apagados e o número não será mais registrado.',
  ignorada: 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.',
} as const;

// ---- list and sample ----

/** The panel's shortcuts, with the dates of "Hoje": there no date means today, here it means every day. */
const shortcuts = (today: string) => periodShortcuts(today).map((s) => (s.de ? s : { ...s, de: today, ate: today }));

/** The parameters of the list's address. `amostra` is the ids of a drawn sample, comma separated. */
export interface ListQuery {
  de?: string;
  ate?: string;
  origem?: string;
  resultado?: string;
  situacao?: string;
  ficha?: string;
  q?: string;
  n?: string;
  pagina?: string;
  acao?: string;
  amostra?: string;
  ordem?: string;
  dir?: string;
}

/** What the list form sent, as the form shows it again (dates are ISO days, the rest are the raw values). */
export interface ListForm {
  de: string;
  ate: string;
  origem: string;
  resultado: string;
  situacao: string;
  ficha: string;
  q: string;
  n: number;
}

/** The filters an address asks for; what is not a known value is left out. */
export function listFilters(client: Client, query: ListQuery): { filters: ConversationFilters; form: ListForm } {
  const pick = <T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined => (allowed.includes(value as T) ? (value as T) : undefined);
  const de = isIsoDate(query.de) ? query.de : '';
  const ate = isIsoDate(query.ate) ? query.ate : '';
  const n = Math.min(50, Math.max(1, Math.floor(Number(query.n)) || 5));
  const filters: ConversationFilters = {
    from: de ? fromLocal(de, client.timezone) : undefined,
    to: ate ? fromLocal(addDays(ate, 1), client.timezone) : undefined,
    origem: pick(query.origem, ORIGENS),
    resultado: pick(query.resultado, ['aberto', 'vendeu', 'nao_comprou'] as const),
    situacao: pick<Situation>(query.situacao, SITUATIONS),
    ficha: pick(query.ficha, ['sem', 'com'] as const),
    q: (query.q ?? '').slice(0, 80),
  };
  const form: ListForm = { de, ate, origem: filters.origem ?? '', resultado: filters.resultado ?? '', situacao: filters.situacao ?? '', ficha: filters.ficha ?? '', q: filters.q ?? '', n };
  return { filters, form };
}

const sampleIds = (raw: string) => [...new Set(raw.split(',').filter((s) => /^[1-9]\d{0,14}$/.test(s)).map(Number))].slice(0, 50);

export interface ConversationLine {
  id: number;
  /** The name, or the phone when there is none; `telefone` is the second line, only under a name. */
  contato: string;
  telefone: string | null;
  /** Null: "sem contato". */
  origem: string | null;
  campanha: string | null;
  resultado: string;
  /** Null: "sem ficha". */
  ficha: { titulo: string; nota: string | null } | null;
  ultima: string;
  falouPorUltimo: 'Loja' | 'Cliente';
  primeiro: string;
}

export interface ConversationsDto {
  loja: LojaDto;
  /** False: the screen warns that the store is not in "Conteúdo". */
  conteudo: boolean;
  form: ListForm;
  /** Today, yesterday, 7 and 30 days, counted from the store's today. */
  atalhos: Shortcut[];
  /** The ids on screen when this is a drawn sample, to keep in the address as `amostra`; null in the list. */
  amostra: string | null;
  /** The column the address asks to order by; null is the order of the list or of the draw. */
  ordem: Sort | null;
  titulo: string;
  linhas: ConversationLine[];
  /** What the screen says when `linhas` is empty. */
  vazio: string;
  pagina: number;
  paginas: number;
  opcoes: Record<'origem' | 'resultado' | 'situacao' | 'ficha', { valor: string; rotulo: string }[]>;
}

const line = (client: Client) => (r: ConversationRow): ConversationLine => ({
  id: r.id,
  contato: r.name ?? formatPhone(r.phone),
  telefone: r.name ? formatPhone(r.phone) : null,
  origem: r.origem ? ORIGEM_LABEL[r.origem] : null,
  campanha: r.campanha || null,
  resultado: r.status ? STATUS_LABEL[r.status] : '—',
  ficha: r.hasNote ? { titulo: r.leadQuality ? QUALITY_LABEL[r.leadQuality] : 'Ficha', nota: r.score ? formatScore(r.score) : null } : null,
  primeiro: dateTime(r.startedAt, client),
  ultima: dateTime(r.lastMessageAt, client),
  falouPorUltimo: r.lastSender === 'loja' ? 'Loja' : 'Cliente',
});

const SORT_TITLE: Record<SortKey, string> = {
  contato: 'Contato',
  primeiro: 'Primeiro contato',
  origem: 'Origem',
  resultado: 'Resultado',
  ficha: 'Ficha',
  ultima: 'Última mensagem',
  falou: 'Falou por último',
};

/**
 * The list of a store. `acao=sortear` draws a new sample by the filters; `amostra` reads again the one
 * already drawn, in its order, without what is gone.
 */
export async function conversationsView(db: Db, client: Client, query: ListQuery, rand: () => number = Math.random, now = Date.now()): Promise<ConversationsDto> {
  const { filters, form } = listFilters(client, query);
  const draw = query.acao === 'sortear';
  const key = SORT_KEYS.find((k) => k === query.ordem);
  const sort: Sort | undefined = key && { key, dir: query.dir === 'desc' ? 'desc' : 'asc' };
  const sample = draw || query.amostra !== undefined;
  let rows: ConversationRow[];
  let total: number;
  let pages = 1;
  let page = 1;
  if (sample) {
    rows = draw ? await drawConversations(db, client, filters, form.n, rand, now) : await conversationsByIds(db, client, sampleIds(query.amostra!), sort);
    total = rows.length;
  } else {
    const asked = Math.floor(Number(query.pagina)) || 1;
    const list = await listConversations(db, client, filters, asked, now, sort);
    ({ rows, total, pages } = list);
    page = Math.min(Math.max(1, asked), pages);
  }
  const s = total === 1 ? '' : 's';
  const values = (list: [string, string][]) => list.map(([valor, rotulo]) => ({ valor, rotulo }));
  return {
    loja: loja(client),
    conteudo: client.conversationMode === 'content',
    form,
    atalhos: shortcuts(localDate(now, client.timezone)),
    amostra: !sample ? null : draw ? rows.map((r) => r.id).join(',') : sampleIds(query.amostra!).filter((id) => rows.some((r) => r.id === id)).join(','),
    ordem: sort ?? null,
    titulo: sample ? `${total} conversa${s} sorteada${s} sem ficha` : sort ? `${total} conversa${s}, por ${SORT_TITLE[sort.key]} (${sort.dir === 'asc' ? 'crescente' : 'decrescente'}).` : `${total} conversa${s}, da mais recente para a mais antiga.`,
    linhas: rows.map(line(client)),
    vazio: sample ? 'Nenhuma conversa sem ficha neste filtro para sortear.' : 'Nenhuma conversa com estes filtros.',
    pagina: page,
    paginas: pages,
    opcoes: {
      origem: values(ORIGENS.map((o) => [o, ORIGEM_LABEL[o]])),
      resultado: values([['aberto', STATUS_LABEL.aberto], ['vendeu', STATUS_LABEL.vendeu], ['nao_comprou', STATUS_LABEL.nao_comprou]]),
      situacao: values(SITUATIONS.map((x) => [x, SITUATION_LABEL[x]])),
      ficha: values([['sem', 'Sem ficha'], ['com', 'Com ficha']]),
    },
  };
}

// ---- the reading note of one conversation ----

/** The conversation an address names, by its id as text; undefined when it is not this store's. */
export async function findConversation(db: Db, client: Client, id: string | number) {
  return /^[1-9]\d{0,14}$/.test(String(id))
    ? db.query.conversations.findFirst({ where: and(eq(conversations.id, Number(id)), eq(conversations.clientId, client.id)) })
    : undefined;
}

/** The reading note as its form shows it: the stored values and what can be picked. */
export interface NoteFormDto {
  /** Null: there is no note yet. */
  salvaEm: string | null;
  /** "Nota 7/10"; null with no applicable criterion. */
  nota: string | null;
  /** The contact has a sale: there is no loss reason. */
  temVenda: boolean;
  lead: LeadQuality | '';
  leads: { valor: LeadQuality | ''; rotulo: string }[];
  motivo: number | null;
  motivos: { id: number; nome: string }[];
  objecoes: { id: number; nome: string; marcada: boolean }[];
  criterios: { id: number; nome: string; valor: Rating | '' }[];
  avaliacoes: { valor: Rating; rotulo: string }[];
  bom: boolean;
  treino: boolean;
  obs: string;
  obsMax: number;
}

export async function noteForm(db: Db, client: Client, conversationId: number): Promise<NoteFormDto> {
  const n = await loadNote(db, conversationId);
  const motivos = await listOptions(db, 'motivo', { includeHidden: true });
  const objecoes = await listOptions(db, 'objecao', { includeHidden: true });
  const criterios = await listOptions(db, 'criterio', { includeHidden: true });
  const name = (o: ReadingOption) => `${o.name}${o.hidden ? ' (oculto)' : ''}`;
  // A hidden item is offered only on the note that already has it.
  const offer = (list: ReadingOption[], used: (id: number) => boolean) => list.filter((o) => !o.hidden || used(o.id));
  const marked = (id: number) => n?.objectionIds.includes(id) ?? false;
  return {
    salvaEm: n ? dateTime(n.updatedAt, client) : null,
    nota: n && n.score.max > 0 ? `Nota ${n.score.points}/${n.score.max}` : null,
    temVenda: await conversationHasSale(db, client, conversationId),
    lead: n?.leadQuality ?? '',
    leads: [{ valor: '', rotulo: 'Não avaliado' }, ...LEAD_QUALITIES.map((q) => ({ valor: q, rotulo: q === 'medio' ? 'Médio' : q === 'bom' ? 'Bom' : 'Ruim' }))],
    motivo: n?.lossReasonId ?? null,
    motivos: offer(motivos, (id) => n?.lossReasonId === id).map((o) => ({ id: o.id, nome: name(o) })),
    objecoes: offer(objecoes, marked).map((o) => ({ id: o.id, nome: name(o), marcada: marked(o.id) })),
    criterios: criterios.map((c) => ({ id: c.id, nome: c.name, valor: n?.criteria[c.id] ?? '' })),
    avaliacoes: (Object.keys(RATING_LABEL) as Rating[]).map((r) => ({ valor: r, rotulo: RATING_LABEL[r] })),
    bom: n?.goodExample ?? false,
    treino: n?.needsTraining ?? false,
    obs: n?.observation ?? '',
    obsMax: OBSERVATION_MAX,
  };
}

// ---- the form and the buttons ----

/** What the form sent, as a note input; unknown values are refused by `saveNote`, not trusted here. */
export function noteFromBody(body: Record<string, unknown>): NoteInput {
  const list = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []);
  const criteria: Record<number, Rating> = {};
  for (const [key, value] of Object.entries(body)) {
    const m = /^crit_(\d+)$/.exec(key);
    if (m && typeof value === 'string' && value) criteria[Number(m[1])] = value as Rating;
  }
  return {
    leadQuality: typeof body.lead === 'string' && body.lead ? (body.lead as LeadQuality) : null,
    lossReasonId: typeof body.motivo === 'string' && body.motivo ? Number(body.motivo) : null,
    objectionIds: list(body.objecao).map(Number).filter(Number.isInteger),
    criteria,
    goodExample: Boolean(body.bom),
    needsTraining: Boolean(body.treino),
    observation: typeof body.obs === 'string' ? body.obs : '',
  };
}

/** "Salvar ficha", from the fields of its form. A refusal writes nothing. */
export async function saveNoteForm(db: Db, client: Client, conversationId: number, body: Record<string, unknown>) {
  const result = await saveNote(db, client, conversationId, noteFromBody(body));
  return result.ok ? { ok: true as const, mensagem: NOTE_MESSAGES.fichaSalva } : { ok: false as const, erro: result.error };
}
