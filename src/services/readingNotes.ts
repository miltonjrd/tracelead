import { and, asc, eq, inArray, max, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import {
  contacts,
  conversations,
  LEAD_QUALITIES,
  RATINGS,
  readingNoteCriteria,
  readingNoteObjections,
  readingNotes,
  readingOptions,
  sales,
  type Client,
  type LeadQuality,
  type OptionKind,
  type Rating,
  type ReadingOption,
} from '../db/schema.js';
import { scoreNote } from './readingScore.js';

export { scoreNote };
export const OBSERVATION_MAX = 2000;
const NAME_MAX = 80;

export class ReadingError extends Error {}
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** The options of one list in screen order; hidden ones only when asked, so new notes never offer them. */
export async function listOptions(db: Db, kind: OptionKind, opts: { includeHidden?: boolean } = {}): Promise<ReadingOption[]> {
  return db
    .select()
    .from(readingOptions)
    .where(and(eq(readingOptions.kind, kind), opts.includeHidden ? undefined : eq(readingOptions.hidden, false)))
    .orderBy(asc(readingOptions.position), asc(readingOptions.id));
}

function cleanName(raw: string): string | ReadingError {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (!name) return new ReadingError('Escreva um nome.');
  if (name.length > NAME_MAX) return new ReadingError(`O nome pode ter até ${NAME_MAX} caracteres.`);
  return name;
}

async function sameName(db: Db, kind: OptionKind, name: string, exceptId?: number): Promise<boolean> {
  const rows = await db.select().from(readingOptions).where(eq(readingOptions.kind, kind));
  return rows.some((r) => r.id !== exceptId && r.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
}

/** Loss reasons and objections can grow; the six criteria are fixed and only change name. */
export async function addOption(db: Db, kind: OptionKind, rawName: string): Promise<Result<{ id: number }>> {
  if (kind === 'criterio') return { ok: false, error: 'Os seis critérios são fixos: só dá para renomear.' };
  const name = cleanName(rawName);
  if (name instanceof ReadingError) return { ok: false, error: name.message };
  if (await sameName(db, kind, name)) return { ok: false, error: 'Já existe um item com esse nome.' };
  const [{ last }] = await db.select({ last: max(readingOptions.position) }).from(readingOptions).where(eq(readingOptions.kind, kind));
  const [row] = await db.insert(readingOptions).values({ kind, name, position: (last ?? 0) + 1 }).returning({ id: readingOptions.id });
  return { ok: true, id: row!.id };
}

export async function renameOption(db: Db, id: number, rawName: string): Promise<Result> {
  const opt = await db.query.readingOptions.findFirst({ where: eq(readingOptions.id, id) });
  if (!opt) return { ok: false, error: 'Item não encontrado.' };
  const name = cleanName(rawName);
  if (name instanceof ReadingError) return { ok: false, error: name.message };
  if (await sameName(db, opt.kind, name, id)) return { ok: false, error: 'Já existe um item com esse nome.' };
  await db.update(readingOptions).set({ name }).where(eq(readingOptions.id, id));
  return { ok: true };
}

/** How many notes carry this option: what a hidden item keeps showing in. */
export async function optionUsage(db: Db, option: ReadingOption): Promise<number> {
  if (option.kind === 'motivo') {
    const [r] = await db.select({ n: sql<number>`count(*)` }).from(readingNotes).where(eq(readingNotes.lossReasonId, option.id));
    return Number(r?.n ?? 0);
  }
  const table = option.kind === 'objecao' ? readingNoteObjections : readingNoteCriteria;
  const [r] = await db.select({ n: sql<number>`count(*)` }).from(table).where(eq(table.optionId, option.id));
  return Number(r?.n ?? 0);
}

/** Notes that use each option, by option id, for the options screen. */
export async function usageByOption(db: Db): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const add = (rows: { id: number | null; n: number }[]) => rows.forEach((r) => r.id !== null && out.set(r.id, (out.get(r.id) ?? 0) + Number(r.n)));
  add(await db.select({ id: readingNotes.lossReasonId, n: sql<number>`count(*)` }).from(readingNotes).groupBy(readingNotes.lossReasonId));
  add(await db.select({ id: readingNoteObjections.optionId, n: sql<number>`count(*)` }).from(readingNoteObjections).groupBy(readingNoteObjections.optionId));
  add(await db.select({ id: readingNoteCriteria.optionId, n: sql<number>`count(*)` }).from(readingNoteCriteria).groupBy(readingNoteCriteria.optionId));
  return out;
}

/** Hides (or shows again) a loss reason or objection. Notes already made keep it; new notes stop offering it. */
export async function hideOption(db: Db, id: number, hidden = true): Promise<Result<{ inUse: number }>> {
  const opt = await db.query.readingOptions.findFirst({ where: eq(readingOptions.id, id) });
  if (!opt) return { ok: false, error: 'Item não encontrado.' };
  if (opt.kind === 'criterio') return { ok: false, error: 'Os seis critérios não podem ser ocultados.' };
  await db.update(readingOptions).set({ hidden }).where(eq(readingOptions.id, id));
  return { ok: true, inUse: await optionUsage(db, opt) };
}

export interface NoteInput {
  leadQuality?: LeadQuality | null;
  lossReasonId?: number | null;
  objectionIds?: number[];
  /** option id of a criterion -> rating */
  criteria?: Record<number, Rating>;
  goodExample?: boolean;
  needsTraining?: boolean;
  observation?: string | null;
}

export interface NoteView {
  leadQuality: LeadQuality | null;
  lossReasonId: number | null;
  objectionIds: number[];
  criteria: Record<number, Rating>;
  goodExample: boolean;
  needsTraining: boolean;
  observation: string;
  updatedAt: number;
  score: { points: number; max: number };
}

/** True when the contact of this conversation has a sale: then the loss reason makes no sense. */
export async function conversationHasSale(db: Db, client: Client, conversationId: number): Promise<boolean> {
  const conv = await db.query.conversations.findFirst({ where: and(eq(conversations.id, conversationId), eq(conversations.clientId, client.id)) });
  if (!conv) return false;
  const contact = await db.query.contacts.findFirst({ where: and(eq(contacts.clientId, client.id), eq(contacts.phone, conv.phone)) });
  if (!contact) return false;
  const sale = await db.query.sales.findFirst({ where: eq(sales.contactId, contact.id) });
  return Boolean(sale);
}

export async function loadNote(db: Db, conversationId: number): Promise<NoteView | null> {
  const note = await db.query.readingNotes.findFirst({ where: eq(readingNotes.conversationId, conversationId) });
  if (!note) return null;
  const objections = await db.select().from(readingNoteObjections).where(eq(readingNoteObjections.conversationId, conversationId));
  const criteria = await db.select().from(readingNoteCriteria).where(eq(readingNoteCriteria.conversationId, conversationId));
  return {
    leadQuality: note.leadQuality,
    lossReasonId: note.lossReasonId,
    objectionIds: objections.map((o) => o.optionId),
    criteria: Object.fromEntries(criteria.map((c) => [c.optionId, c.rating])),
    goodExample: note.goodExample,
    needsTraining: note.needsTraining,
    observation: note.observation ?? '',
    updatedAt: note.updatedAt,
    score: scoreNote(criteria.map((c) => c.rating)),
  };
}

/**
 * Saves (or edits) the reading note of one conversation of this store. Nothing is saved when anything is refused.
 * Works with no contact and with the text and audio already gone: the note never depends on the content.
 */
export async function saveNote(db: Db, client: Client, conversationId: number, input: NoteInput, now = Date.now()): Promise<Result<{ score: { points: number; max: number } }>> {
  const conv = await db.query.conversations.findFirst({ where: and(eq(conversations.id, conversationId), eq(conversations.clientId, client.id)) });
  if (!conv) return { ok: false, error: 'Conversa não encontrada.' };

  const observation = (input.observation ?? '').trim();
  if (observation.length > OBSERVATION_MAX) return { ok: false, error: `A observação pode ter até ${OBSERVATION_MAX} caracteres (tem ${observation.length}).` };
  const quality = input.leadQuality ?? null;
  if (quality !== null && !(LEAD_QUALITIES as readonly string[]).includes(quality)) return { ok: false, error: 'Qualidade do lead inválida.' };

  const previous = await loadNote(db, conversationId);
  const hasSale = await conversationHasSale(db, client, conversationId);
  const lossReasonId = hasSale ? null : (input.lossReasonId ?? null);
  const objectionIds = [...new Set(input.objectionIds ?? [])];
  const criteria = Object.entries(input.criteria ?? {}).map(([id, rating]) => [Number(id), rating] as const);

  const wanted = [...objectionIds, ...criteria.map(([id]) => id), ...(lossReasonId !== null ? [lossReasonId] : [])];
  const found = wanted.length ? await db.select().from(readingOptions).where(inArray(readingOptions.id, wanted)) : [];
  const byId = new Map(found.map((o) => [o.id, o]));
  const wasUsed = (id: number) => previous && (previous.lossReasonId === id || previous.objectionIds.includes(id) || id in previous.criteria);
  const check = (id: number, kind: OptionKind): string | null => {
    const o = byId.get(id);
    if (!o || o.kind !== kind) return 'Opção inválida na ficha.';
    // A hidden item stays on the notes that already have it, but cannot be picked anew.
    if (o.hidden && !wasUsed(id)) return `“${o.name}” foi ocultado e não pode ser escolhido de novo.`;
    return null;
  };
  if (lossReasonId !== null) {
    const bad = check(lossReasonId, 'motivo');
    if (bad) return { ok: false, error: bad };
  }
  for (const id of objectionIds) {
    const bad = check(id, 'objecao');
    if (bad) return { ok: false, error: bad };
  }
  for (const [id, rating] of criteria) {
    const bad = check(id, 'criterio');
    if (bad) return { ok: false, error: bad };
    if (!(RATINGS as readonly string[]).includes(rating)) return { ok: false, error: 'Avaliação inválida.' };
  }

  db.transaction((tx) => {
    tx.insert(readingNotes)
      .values({ conversationId, leadQuality: quality, lossReasonId, goodExample: Boolean(input.goodExample), needsTraining: Boolean(input.needsTraining), observation: observation || null, updatedAt: now })
      .onConflictDoUpdate({
        target: readingNotes.conversationId,
        set: { leadQuality: quality, lossReasonId, goodExample: Boolean(input.goodExample), needsTraining: Boolean(input.needsTraining), observation: observation || null, updatedAt: now },
      })
      .run();
    tx.delete(readingNoteObjections).where(eq(readingNoteObjections.conversationId, conversationId)).run();
    tx.delete(readingNoteCriteria).where(eq(readingNoteCriteria.conversationId, conversationId)).run();
    if (objectionIds.length) tx.insert(readingNoteObjections).values(objectionIds.map((optionId) => ({ conversationId, optionId }))).run();
    if (criteria.length) tx.insert(readingNoteCriteria).values(criteria.map(([optionId, rating]) => ({ conversationId, optionId, rating }))).run();
  });
  return { ok: true, score: scoreNote(criteria.map(([, r]) => r)) };
}
