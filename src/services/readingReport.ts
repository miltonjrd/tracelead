import { and, eq, gte, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import {
  contacts,
  conversationMessages,
  conversations,
  readingNoteCriteria,
  readingNoteObjections,
  readingNotes,
  readingOptions,
  type Client,
  type LeadQuality,
  type Rating,
} from '../db/schema.js';
import { DAY_MS } from '../lib/time.js';
import { BUCKETS, bucketOf, firstResponseMs, type Bucket } from './attendance.js';
import { scoreNote } from './readingScore.js';

/** Below this many notes in the period the numbers are too thin to conclude anything. */
export const FEW_NOTES = 5;

export type Outcome = 'vendeu' | 'nao_comprou' | 'aberto';

export interface CriterionShare {
  id: number;
  name: string;
  fez: number;
  parcial: number;
  naoFez: number;
  /** Notes that rated this criterion as something other than "não se aplica". */
  rated: number;
}

export interface ReadingReport {
  notes: number;
  /** Average score as a percentage of the maximum of each note (0 to 100); null when no note had applicable criteria. */
  avgPct: number | null;
  few: boolean;
  /** Average percentage of notes whose contact bought and of those whose contact did not (or has no contact). */
  avgSold: number | null;
  avgNotSold: number | null;
  motivos: { name: string; count: number }[];
  objecoes: { name: string; count: number }[];
  criteria: CriterionShare[];
  /** The criterion with the most "não fez"; null when nobody was marked "não fez". */
  worst: CriterionShare | null;
  /** Lead quality against the result of the contact; notes without a contact are left out. */
  quality: Record<LeadQuality | 'sem', Record<Outcome, number>>;
  withoutContact: number;
  /** Average percentage by band of the first response time. */
  byBucket: Record<Bucket, { notes: number; avgPct: number | null }>;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (s: { points: number; max: number }) => (s.max > 0 ? (s.points / s.max) * 100 : null);

/** What the reading notes saved in `[from, to)` show: the date a note counts for is the day it was saved. */
export async function readingReport(db: Db, client: Client, range: { from: number; to: number }, now = Date.now()): Promise<ReadingReport> {
  const rows = await db
    .select({
      id: conversations.id,
      firstClientAt: conversations.firstClientAt,
      quality: readingNotes.leadQuality,
      lossReasonId: readingNotes.lossReasonId,
      status: contacts.status,
    })
    .from(readingNotes)
    .innerJoin(conversations, eq(conversations.id, readingNotes.conversationId))
    .leftJoin(contacts, and(eq(contacts.clientId, conversations.clientId), eq(contacts.phone, conversations.phone)))
    .where(and(eq(conversations.clientId, client.id), gte(readingNotes.updatedAt, range.from), lt(readingNotes.updatedAt, range.to)));

  const ids = rows.map((r) => r.id);
  const options = await db.select().from(readingOptions);
  const optionName = new Map(options.map((o) => [o.id, o.name]));
  const criteriaRows = ids.length ? await db.select().from(readingNoteCriteria).where(inArray(readingNoteCriteria.conversationId, ids)) : [];
  const objectionRows = ids.length ? await db.select().from(readingNoteObjections).where(inArray(readingNoteObjections.conversationId, ids)) : [];
  const msgRows = ids.length
    ? await db
        .select({ conversationId: conversationMessages.conversationId, sender: conversationMessages.sender, sentAt: conversationMessages.sentAt })
        .from(conversationMessages)
        .where(inArray(conversationMessages.conversationId, ids))
        .orderBy(conversationMessages.sentAt, conversationMessages.id)
    : [];

  const ratingsOf = new Map<number, Rating[]>();
  for (const c of criteriaRows) ratingsOf.set(c.conversationId, [...(ratingsOf.get(c.conversationId) ?? []), c.rating]);
  const msgsOf = new Map<number, { sender: 'cliente' | 'loja'; sentAt: number }[]>();
  for (const m of msgRows) msgsOf.set(m.conversationId, [...(msgsOf.get(m.conversationId) ?? []), m]);

  const scores = new Map<number, number | null>(rows.map((r) => [r.id, pct(scoreNote(ratingsOf.get(r.id) ?? []))]));
  const all = [...scores.values()].filter((v): v is number => v !== null);
  const sold = rows.filter((r) => r.status === 'vendeu').map((r) => scores.get(r.id)).filter((v): v is number => v != null);
  const notSold = rows.filter((r) => r.status !== 'vendeu').map((r) => scores.get(r.id)).filter((v): v is number => v != null);

  const count = (names: (string | undefined)[]) => {
    const m = new Map<string, number>();
    for (const n of names) if (n) m.set(n, (m.get(n) ?? 0) + 1);
    return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'));
  };

  const criteria: CriterionShare[] = options
    .filter((o) => o.kind === 'criterio')
    .sort((a, b) => a.position - b.position)
    .map((o) => {
      const given = criteriaRows.filter((c) => c.optionId === o.id && c.rating !== 'na');
      return {
        id: o.id,
        name: o.name,
        fez: given.filter((c) => c.rating === 'fez').length,
        parcial: given.filter((c) => c.rating === 'parcial').length,
        naoFez: given.filter((c) => c.rating === 'nao_fez').length,
        rated: given.length,
      };
    });
  const worst = [...criteria].filter((c) => c.naoFez > 0).sort((a, b) => b.naoFez - a.naoFez || b.naoFez / b.rated - a.naoFez / a.rated || a.name.localeCompare(b.name, 'pt-BR'))[0] ?? null;

  const quality: ReadingReport['quality'] = { bom: blank(), medio: blank(), ruim: blank(), sem: blank() };
  let withoutContact = 0;
  for (const r of rows) {
    if (!r.status) {
      withoutContact++;
      continue;
    }
    quality[r.quality ?? 'sem'][r.status]++;
  }

  const buckets: Record<Bucket, number[]> = { ate5: [], ate30: [], ate2h: [], mais2h: [], sem: [] };
  for (const r of rows) {
    const score = scores.get(r.id);
    if (score == null || r.firstClientAt === null) continue;
    const response = firstResponseMs(msgsOf.get(r.id) ?? [], r.firstClientAt);
    // Still inside the first 24 h without an answer: not "sem resposta" yet.
    if (response === null && now - r.firstClientAt <= DAY_MS) continue;
    buckets[bucketOf(response)].push(score);
  }

  return {
    notes: rows.length,
    avgPct: avg(all),
    few: rows.length < FEW_NOTES,
    avgSold: avg(sold),
    avgNotSold: avg(notSold),
    motivos: count(rows.map((r) => (r.lossReasonId ? optionName.get(r.lossReasonId) : undefined))),
    objecoes: count(objectionRows.map((o) => optionName.get(o.optionId))),
    criteria,
    worst,
    quality,
    withoutContact,
    byBucket: Object.fromEntries(BUCKETS.map((b) => [b, { notes: buckets[b].length, avgPct: avg(buckets[b]) }])) as ReadingReport['byBucket'],
  };
}

function blank(): Record<Outcome, number> {
  return { vendeu: 0, nao_comprou: 0, aberto: 0 };
}
