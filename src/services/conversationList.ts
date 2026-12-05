import { and, desc, eq, gte, inArray, like, lt, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import {
  contacts,
  conversationMessages,
  conversations,
  readingNoteCriteria,
  readingNotes,
  type Client,
  type LeadQuality,
  type Origem,
  type Rating,
} from '../db/schema.js';
import { DAY_MS } from '../lib/time.js';
import { firstResponseMs, followUps } from './attendance.js';
import { ORIGEM_LABEL, STATUS_LABEL } from '../views/labels.js';
import { scoreNote } from './readingScore.js';

export const SITUATIONS = ['sem_resposta', 'lenta', 'parada', 'followup'] as const;
export type Situation = (typeof SITUATIONS)[number];

export const SORT_KEYS = ['contato', 'primeiro', 'origem', 'resultado', 'ficha', 'ultima', 'falou'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export interface Sort {
  key: SortKey;
  dir: 'asc' | 'desc';
}

export interface ConversationFilters {
  /** On the last message of the conversation: `[from, to)`. */
  from?: number;
  to?: number;
  origem?: Origem;
  resultado?: 'aberto' | 'vendeu' | 'nao_comprou';
  /**
   * sem_resposta: the store did not answer within 24 h of the first client message.
   * lenta: answered, but the first answer took more than 30 min.
   * parada: no message for more than 24 h.
   * followup: the store came back after 24 h or more of silence at least once.
   */
  situacao?: Situation;
  ficha?: 'sem' | 'com';
  /** Phone digits or part of the contact's name. */
  q?: string;
}

export interface ConversationRow {
  id: number;
  phone: string;
  name: string | null;
  origem: Origem | null;
  status: 'aberto' | 'vendeu' | 'nao_comprou' | null;
  campanha: string | null;
  startedBy: 'cliente' | 'loja';
  startedAt: number;
  lastMessageAt: number;
  lastSender: 'cliente' | 'loja';
  hasNote: boolean;
  leadQuality: LeadQuality | null;
  /** Points of the six criteria, null while there is no note or every criterion is "não se aplica". */
  score: { points: number; max: number } | null;
}

const PAGE = 100;
const SLOW_MS = 30 * 60 * 1000;

function conditions(client: Client, f: ConversationFilters): SQL[] {
  const where: SQL[] = [eq(conversations.clientId, client.id)];
  if (f.from !== undefined) where.push(gte(conversations.lastMessageAt, f.from));
  if (f.to !== undefined) where.push(lt(conversations.lastMessageAt, f.to));
  if (f.origem) where.push(eq(contacts.origem, f.origem));
  if (f.resultado) where.push(eq(contacts.status, f.resultado));
  if (f.ficha === 'sem') where.push(sql`${readingNotes.conversationId} IS NULL`);
  if (f.ficha === 'com') where.push(sql`${readingNotes.conversationId} IS NOT NULL`);
  const q = f.q?.trim();
  if (q) {
    const digits = q.replace(/\D/g, '');
    // A typed % or _ is a letter to look for, not a wildcard.
    const escaped = q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
    const parts: SQL[] = [sql`lower(${contacts.name}) LIKE ${`%${escaped}%`} ESCAPE '\\'`];
    if (digits) parts.push(like(conversations.phone, `%${digits}%`));
    where.push(or(...parts)!);
  }
  return where;
}

async function load(db: Db, client: Client, f: ConversationFilters, ids?: number[]) {
  return db
    .select({
      id: conversations.id,
      phone: conversations.phone,
      name: contacts.name,
      origem: contacts.origem,
      status: contacts.status,
      campanha: contacts.campanha,
      startedBy: conversations.startedBy,
      startedAt: conversations.startedAt,
      firstClientAt: conversations.firstClientAt,
      lastMessageAt: conversations.lastMessageAt,
      lastSender: conversations.lastSender,
      noteId: readingNotes.conversationId,
      leadQuality: readingNotes.leadQuality,
    })
    .from(conversations)
    .leftJoin(contacts, and(eq(contacts.clientId, conversations.clientId), eq(contacts.phone, conversations.phone)))
    .leftJoin(readingNotes, eq(readingNotes.conversationId, conversations.id))
    .where(and(...conditions(client, f), ids ? inArray(conversations.id, ids) : undefined))
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.id));
}

/** Keeps the conversations in the given situation; the rules are the ones of the Atendimento screen. */
async function bySituation<T extends { id: number; firstClientAt: number | null; lastMessageAt: number }>(db: Db, rows: T[], situacao: Situation, now: number): Promise<T[]> {
  if (situacao === 'parada') return rows.filter((r) => r.lastMessageAt < now - DAY_MS);
  if (rows.length === 0) return rows;
  const msgs = new Map<number, { sender: 'cliente' | 'loja'; sentAt: number }[]>();
  const found = await db
    .select({ conversationId: conversationMessages.conversationId, sender: conversationMessages.sender, sentAt: conversationMessages.sentAt })
    .from(conversationMessages)
    .where(inArray(conversationMessages.conversationId, rows.map((r) => r.id)))
    .orderBy(conversationMessages.sentAt, conversationMessages.id);
  for (const m of found) msgs.set(m.conversationId, [...(msgs.get(m.conversationId) ?? []), m]);
  return rows.filter((r) => {
    const list = msgs.get(r.id) ?? [];
    if (situacao === 'followup') return followUps(list) > 0;
    if (r.firstClientAt === null) return false;
    const response = firstResponseMs(list, r.firstClientAt);
    if (situacao === 'lenta') return response !== null && response > SLOW_MS && response <= DAY_MS;
    return (response === null || response > DAY_MS) && now - r.firstClientAt > DAY_MS;
  });
}

type Loaded = Awaited<ReturnType<typeof load>>[number];

const QUALITY_ORDER: Record<LeadQuality, number> = { bom: 0, medio: 1, ruim: 2 };

/** What each column is ordered by; null (nothing to show) goes last in both directions. */
const SORT_VALUE: Record<SortKey, (r: Loaded) => string | number | null> = {
  contato: (r) => r.name ?? r.phone,
  primeiro: (r) => r.startedAt,
  origem: (r) => (r.origem ? ORIGEM_LABEL[r.origem] : null),
  resultado: (r) => (r.status ? STATUS_LABEL[r.status] : null),
  // Lead bom, médio, ruim, then a note without quality.
  ficha: (r) => (r.noteId === null ? null : r.leadQuality ? QUALITY_ORDER[r.leadQuality] : 3),
  ultima: (r) => r.lastMessageAt,
  falou: (r) => r.lastSender,
};

const collator = new Intl.Collator('pt-BR');

/** A new array in the asked order; ties keep the order the rows came in. */
function sortRows(rows: Loaded[], sort?: Sort): Loaded[] {
  if (!sort) return rows;
  const value = SORT_VALUE[sort.key];
  const way = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return way * (typeof x === 'number' ? x - (y as number) : collator.compare(x, y as string));
  });
}

async function withScores(db: Db, rows: Awaited<ReturnType<typeof load>>): Promise<ConversationRow[]> {
  const noted = rows.filter((r) => r.noteId !== null).map((r) => r.id);
  const ratings = new Map<number, Rating[]>();
  if (noted.length) {
    const found = await db.select().from(readingNoteCriteria).where(inArray(readingNoteCriteria.conversationId, noted));
    for (const c of found) ratings.set(c.conversationId, [...(ratings.get(c.conversationId) ?? []), c.rating]);
  }
  return rows.map((r) => {
    const score = r.noteId !== null ? scoreNote(ratings.get(r.id) ?? []) : null;
    return {
      id: r.id,
      phone: r.phone,
      name: r.name,
      origem: r.origem,
      status: r.status,
      campanha: r.campanha,
      startedBy: r.startedBy,
      startedAt: r.startedAt,
      lastMessageAt: r.lastMessageAt,
      lastSender: r.lastSender,
      hasNote: r.noteId !== null,
      leadQuality: r.leadQuality,
      score: score && score.max > 0 ? score : null,
    };
  });
}

/** The conversations of a store, newest message first, `PAGE` per page. */
export async function listConversations(db: Db, client: Client, filters: ConversationFilters, page = 1, now = Date.now(), sort?: Sort): Promise<{ rows: ConversationRow[]; total: number; pages: number }> {
  let rows = await load(db, client, filters);
  if (filters.situacao) rows = await bySituation(db, rows, filters.situacao, now);
  rows = sortRows(rows, sort);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { rows: await withScores(db, rows.slice((p - 1) * PAGE, p * PAGE)), total: rows.length, pages };
}

/** `n` conversations of the current filter that still have no reading note, picked at random. */
export async function drawConversations(db: Db, client: Client, filters: ConversationFilters, n: number, rand: () => number = Math.random, now = Date.now()): Promise<ConversationRow[]> {
  let rows = await load(db, client, { ...filters, ficha: 'sem' });
  if (filters.situacao) rows = await bySituation(db, rows, filters.situacao, now);
  // Fisher-Yates, so every conversation of the filter has the same chance.
  const pool = [...rows];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const count = Math.max(0, Math.min(Math.floor(n) || 0, pool.length));
  return withScores(db, pool.slice(0, count));
}

/** These conversations of the store, in the order of `ids`; the ones that are gone are left out. */
export async function conversationsByIds(db: Db, client: Client, ids: number[], sort?: Sort): Promise<ConversationRow[]> {
  if (!ids.length) return [];
  const found = new Map((await load(db, client, {}, ids)).map((r) => [r.id, r]));
  return withScores(db, sortRows(ids.flatMap((id) => found.get(id) ?? []), sort));
}
