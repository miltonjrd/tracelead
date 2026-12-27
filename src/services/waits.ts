import { and, asc, eq, gt, gte, inArray, lt, max } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contactPastMarks, contacts, conversationBlocks, conversationMessages, conversations, leadWaitDismissals, type Client, type Sender } from '../db/schema.js';
import { deadlineAt, hoursFromColumn } from '../lib/businessHours.js';
import { DAY_MS } from '../lib/time.js';

/** A wait nobody answered or dismissed leaves the alert this long after the last message of the lead. */
export const WAIT_LIFETIME_MS = 7 * DAY_MS;

/** Only these stores record when the store itself answers. */
export function hasAlert(client: Client): boolean {
  return client.active && client.whatsappMode === 'baileys' && client.conversationMode !== 'off';
}

/** From the first unanswered message of the client until the next message of the store. */
export interface Wait {
  startAt: number;
  lastClientAt: number;
  /** The store reply that ended it; null while unanswered. */
  endedAt: number | null;
  dismissed: boolean;
}

interface Msg {
  sender: Sender;
  sentAt: number;
}

/**
 * The waits of one chat, from its messages in date order. A dismissal covers the messages up to its
 * instant: a later message of the client starts a new wait.
 */
export function waitsOf(messages: Msg[], dismissals: number[]): Wait[] {
  const waits: Wait[] = [];
  let open: Wait | null = null;
  const dismissedBefore = (w: Wait, next: number) => dismissals.some((u) => u >= w.lastClientAt && u < next);
  const close = (endedAt: number | null, next: number) => {
    if (!open) return;
    waits.push({ ...open, endedAt, dismissed: dismissedBefore(open, next) });
    open = null;
  };
  for (const m of messages) {
    if (m.sender === 'loja') close(m.sentAt, m.sentAt);
    else {
      if (open && dismissedBefore(open, m.sentAt)) close(null, m.sentAt);
      if (open) open.lastClientAt = m.sentAt;
      else open = { startAt: m.sentAt, lastClientAt: m.sentAt, endedAt: null, dismissed: false };
    }
  }
  close(null, Infinity);
  return waits;
}

/** The waits of each given conversation of a store, keyed by conversation id. */
async function loadWaits(db: Db, clientId: number, convs: { id: number; phone: string }[]): Promise<Map<number, Wait[]>> {
  const out = new Map<number, Wait[]>();
  if (!convs.length) return out;
  const rows = await db
    .select({ conversationId: conversationMessages.conversationId, sender: conversationMessages.sender, sentAt: conversationMessages.sentAt })
    .from(conversationMessages)
    .where(inArray(conversationMessages.conversationId, convs.map((c) => c.id)))
    .orderBy(asc(conversationMessages.sentAt), asc(conversationMessages.id));
  const messages = new Map<number, Msg[]>();
  for (const r of rows) {
    const list = messages.get(r.conversationId);
    if (list) list.push(r);
    else messages.set(r.conversationId, [r]);
  }
  const dismissals = await db.select().from(leadWaitDismissals).where(eq(leadWaitDismissals.clientId, clientId));
  for (const c of convs) {
    out.set(c.id, waitsOf(messages.get(c.id) ?? [], dismissals.filter((d) => d.phone === c.phone).map((d) => d.upToAt)));
  }
  return out;
}

/** Numbers under "Limpar" or "Ignorar": nothing more is recorded for them, so a reply would never be seen. */
async function blockedPhones(db: Db, clientId: number): Promise<Set<string>> {
  const rows = await db.select({ phone: conversationBlocks.phone }).from(conversationBlocks).where(eq(conversationBlocks.clientId, clientId));
  return new Set(rows.map((r) => r.phone));
}

export interface OverdueLead {
  contactId: number;
  conversationId: number;
  name: string | null;
  phone: string;
  startAt: number;
  lastClientAt: number;
}

/** Open leads whose current wait already used up the store's deadline, the longest wait first. */
export async function overdueLeads(db: Db, client: Client, now = Date.now()): Promise<OverdueLead[]> {
  if (!hasAlert(client)) return [];
  const rows = await db
    .select({ id: conversations.id, phone: conversations.phone, contactId: contacts.id, name: contacts.name })
    .from(conversations)
    .innerJoin(contacts, and(eq(contacts.clientId, conversations.clientId), eq(contacts.phone, conversations.phone)))
    .where(
      and(
        eq(conversations.clientId, client.id),
        eq(conversations.lastSender, 'cliente'),
        gt(conversations.lastMessageAt, now - WAIT_LIFETIME_MS),
        eq(contacts.status, 'aberto'),
      ),
    );
  const blocked = await blockedPhones(db, client.id);
  const candidates = rows.filter((r) => !blocked.has(r.phone));
  const waits = await loadWaits(db, client.id, candidates);
  const hours = hoursFromColumn(client.businessHours);
  const out: OverdueLead[] = [];
  for (const c of candidates) {
    const wait = waits.get(c.id)!.at(-1);
    if (!wait || wait.endedAt !== null || wait.dismissed) continue;
    const due = deadlineAt(wait.startAt, client.alertMinutes, client.timezone, hours);
    if (due === null || due > now) continue;
    out.push({ contactId: c.contactId, conversationId: c.id, name: c.name, phone: c.phone, startAt: wait.startAt, lastClientAt: wait.lastClientAt });
  }
  return out.sort((a, b) => a.startAt - b.startAt);
}

/**
 * "Não precisa responder": dismisses the lead up to `upToAt`, the last message the screen showed, and never
 * past the last one recorded. False when the contact is not of this store.
 */
export async function dismissWait(db: Db, clientId: number, contactId: number, upToAt: number, now = Date.now()): Promise<boolean> {
  const contact = await db.query.contacts.findFirst({ where: and(eq(contacts.id, contactId), eq(contacts.clientId, clientId)) });
  if (!contact) return false;
  const [last] = await db
    .select({ at: max(conversationMessages.sentAt) })
    .from(conversationMessages)
    .innerJoin(conversations, eq(conversations.id, conversationMessages.conversationId))
    .where(and(eq(conversations.clientId, clientId), eq(conversations.phone, contact.phone), eq(conversationMessages.sender, 'cliente')));
  if (last?.at == null || !Number.isInteger(upToAt) || upToAt <= 0) return true;
  await db
    .insert(leadWaitDismissals)
    .values({ clientId, phone: contact.phone, upToAt: Math.min(upToAt, last.at), createdAt: now })
    .onConflictDoNothing();
  return true;
}

export interface StoreWaits {
  client: Client;
  leads: OverdueLead[];
}

/** The overdue leads of every store that has any, in the order of `stores`. */
export async function overdueByStore(db: Db, stores: Client[], now = Date.now()): Promise<StoreWaits[]> {
  const out: StoreWaits[] = [];
  for (const client of stores) {
    const leads = await overdueLeads(db, client, now);
    if (leads.length) out.push({ client, leads });
  }
  return out;
}

export const countLeads = (groups: StoreWaits[]) => groups.reduce((n, g) => n + g.leads.length, 0);

/** How far before a period a chat may have gone quiet and still fall due inside it: 480 minutes even at 1 h a week. */
const DUE_LOOKBACK_MS = 90 * DAY_MS;

/**
 * Waits of leads that used up the deadline in `[from, to)`, answered later or not; null for a store without
 * the alert. Left out: dismissed waits, leads already marked when it would fall due, and cleared chats
 * whose wait has no recorded reply.
 */
export async function countOverdueWaits(db: Db, client: Client, range: { from: number; to: number }, now = Date.now()): Promise<number | null> {
  if (!hasAlert(client)) return null;
  const convs = await db
    .select({ id: conversations.id, phone: conversations.phone, contactId: contacts.id, status: contacts.status, statusAt: contacts.statusAt })
    .from(conversations)
    .innerJoin(contacts, and(eq(contacts.clientId, conversations.clientId), eq(contacts.phone, conversations.phone)))
    .where(and(eq(conversations.clientId, client.id), gte(conversations.lastMessageAt, range.from - DUE_LOOKBACK_MS), lt(conversations.startedAt, range.to)));
  const waits = await loadWaits(db, client.id, convs);
  const blocked = await blockedPhones(db, client.id);
  const past = await db.select().from(contactPastMarks).where(eq(contactPastMarks.clientId, client.id));
  const wasMarked = (contactId: number, at: number) => past.some((m) => m.contactId === contactId && m.markedAt <= at && at < m.endedAt);
  const hours = hoursFromColumn(client.businessHours);
  let total = 0;
  for (const c of convs) {
    for (const w of waits.get(c.id)!) {
      if (w.dismissed || (w.endedAt === null && blocked.has(c.phone))) continue;
      const due = deadlineAt(w.startAt, client.alertMinutes, client.timezone, hours);
      if (due === null || due > now || due < range.from || due >= range.to) continue;
      if (w.endedAt !== null && w.endedAt <= due) continue;
      if ((c.status !== 'aberto' && c.statusAt <= due) || wasMarked(c.contactId, due)) continue;
      total++;
    }
  }
  return total;
}
