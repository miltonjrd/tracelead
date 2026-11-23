import { and, asc, eq, gte, inArray, lt, min } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contacts, conversationMessages, conversations, type CONTACT_STATUS, type ORIGENS } from '../db/schema.js';
import type { Client } from '../db/schema.js';
import { hoursFromColumn, isWithinHours } from '../lib/businessHours.js';
import { DAY_MS } from '../lib/time.js';

const MIN = 60 * 1000;
/** Response bands, in the order they are shown. */
export const BUCKETS = ['ate5', 'ate30', 'ate2h', 'mais2h', 'sem'] as const;
export type Bucket = (typeof BUCKETS)[number];
export type Status = (typeof CONTACT_STATUS)[number];
export type Origem = (typeof ORIGENS)[number];
export type BucketCounts = Record<Bucket, number>;

export interface AttendanceReport {
  /** Conversations whose first client message fell in the period and whose 24 h window is closed or answered. */
  total: number;
  /** Still inside the 24 h window without a store reply: not yet "sem resposta", left out of the bands. */
  waiting: number;
  buckets: BucketCounts;
  /** Median of the first-response time, in ms; null when nobody answered. */
  medianMs: number | null;
  /** Same bands for conversations that began inside / outside business hours. */
  withinHours: { total: number; buckets: BucketCounts };
  outsideHours: { total: number; buckets: BucketCounts };
  /** Conversations idle for more than 24 h, by who spoke last. */
  stalled: { loja: number; cliente: number };
  followUp: { messages: number; conversations: number };
  /** For each band: how many conversations became sold / not bought / open. Only conversations with a contact. */
  outcome: Record<Bucket, Record<Status, number>>;
  origin: Partial<Record<Origem, BucketCounts>>;
  campaign: Record<string, BucketCounts>;
  /** Conversations the store started and the phone never became a contact: counted in the bands, left out of the crosses. */
  withoutContact: number;
  /** First message recorded for the store; null when nothing was recorded yet. */
  since: number | null;
}

export const NO_CAMPAIGN = '(sem campanha)';
const zero = (): BucketCounts => ({ ate5: 0, ate30: 0, ate2h: 0, mais2h: 0, sem: 0 });

export function bucketOf(responseMs: number | null): Bucket {
  if (responseMs === null || responseMs > DAY_MS) return 'sem';
  if (responseMs <= 5 * MIN) return 'ate5';
  if (responseMs <= 30 * MIN) return 'ate30';
  if (responseMs <= 120 * MIN) return 'ate2h';
  return 'mais2h';
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

interface Msg {
  sender: 'cliente' | 'loja';
  sentAt: number;
}

/** First store message after the first client message, as a delay in ms; null when there is none. */
export function firstResponseMs(msgs: Msg[], firstClientAt: number): number | null {
  const reply = msgs.find((m) => m.sender === 'loja' && m.sentAt > firstClientAt);
  return reply ? reply.sentAt - firstClientAt : null;
}

/**
 * A follow-up is a store message sent 24 h or more after the message before it, once the client has spoken:
 * the store reaching out again after a silence. Several messages sent together count once.
 */
export function followUps(msgs: Msg[]): number {
  let n = 0;
  let clientSpoke = false;
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i]!;
    if (m.sender === 'cliente') clientSpoke = true;
    else if (clientSpoke && i > 0 && m.sentAt - msgs[i - 1]!.sentAt >= DAY_MS) n++;
  }
  return n;
}

/** Response metrics for the conversations whose first client message is in `[from, to)`. */
export async function attendanceReport(db: Db, client: Client, range: { from: number; to: number }, now = Date.now()): Promise<AttendanceReport> {
  const hours = hoursFromColumn(client.businessHours);
  const convs = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.clientId, client.id), gte(conversations.firstClientAt, range.from), lt(conversations.firstClientAt, range.to)));

  const byConv = new Map<number, Msg[]>();
  if (convs.length > 0) {
    const rows = await db
      .select({ conversationId: conversationMessages.conversationId, sender: conversationMessages.sender, sentAt: conversationMessages.sentAt })
      .from(conversationMessages)
      .where(inArray(conversationMessages.conversationId, convs.map((c) => c.id)))
      .orderBy(asc(conversationMessages.sentAt), asc(conversationMessages.id));
    for (const r of rows) byConv.set(r.conversationId, [...(byConv.get(r.conversationId) ?? []), { sender: r.sender, sentAt: r.sentAt }]);
  }

  const phones = convs.map((c) => c.phone);
  const contactRows = phones.length
    ? await db.select().from(contacts).where(and(eq(contacts.clientId, client.id), inArray(contacts.phone, phones)))
    : [];
  const contactByPhone = new Map(contactRows.map((c) => [c.phone, c]));

  const report: AttendanceReport = {
    total: 0,
    waiting: 0,
    buckets: zero(),
    medianMs: null,
    withinHours: { total: 0, buckets: zero() },
    outsideHours: { total: 0, buckets: zero() },
    stalled: { loja: 0, cliente: 0 },
    followUp: { messages: 0, conversations: 0 },
    outcome: { ate5: blank(), ate30: blank(), ate2h: blank(), mais2h: blank(), sem: blank() },
    origin: {},
    campaign: {},
    withoutContact: 0,
    since: null,
  };
  const answered: number[] = [];

  for (const c of convs) {
    const msgs = byConv.get(c.id) ?? [];
    const firstClientAt = c.firstClientAt!;
    const response = firstResponseMs(msgs, firstClientAt);

    if (c.lastMessageAt < now - DAY_MS) report.stalled[c.lastSender]++;
    const fu = followUps(msgs);
    if (fu > 0) {
      report.followUp.messages += fu;
      report.followUp.conversations++;
    }

    // The 24 h window is still open and the store has not answered: not "sem resposta" yet.
    if (response === null && now - firstClientAt <= DAY_MS) {
      report.waiting++;
      continue;
    }
    const bucket = bucketOf(response);
    report.total++;
    report.buckets[bucket]++;
    if (response !== null && response <= DAY_MS) answered.push(response);
    const side = isWithinHours(firstClientAt, client.timezone, hours) ? report.withinHours : report.outsideHours;
    side.total++;
    side.buckets[bucket]++;

    const contact = contactByPhone.get(c.phone);
    if (!contact) {
      report.withoutContact++;
      continue;
    }
    report.outcome[bucket][contact.status]++;
    (report.origin[contact.origem] ??= zero())[bucket]++;
    (report.campaign[contact.campanha || NO_CAMPAIGN] ??= zero())[bucket]++;
  }

  report.medianMs = median(answered);
  const [first] = await db.select({ at: min(conversationMessages.sentAt) }).from(conversationMessages).where(eq(conversationMessages.clientId, client.id));
  report.since = first?.at ?? null;
  return report;
}

function blank(): Record<Status, number> {
  return { aberto: 0, vendeu: 0, nao_comprou: 0 };
}
