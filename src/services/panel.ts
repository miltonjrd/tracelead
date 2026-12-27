import { and, asc, count, desc, eq, gt, gte, inArray, isNull, like, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contacts, funnelStages, ORIGENS, sales, type Client, type Contact, type Origem, type Sale } from '../db/schema.js';
import { keepMark } from './marks.js';
import { ORIGEM_LABEL } from '../views/labels.js';
import { addDays, DAY_MS, fromLocal, isIsoDate, localDate } from '../lib/time.js';

export class PanelError extends Error {}

/** A sale asked for a contact that already has one: the screen is stale and has to read the list again. */
export class AlreadySoldError extends PanelError {
  constructor() {
    super('Esse contato já foi marcado como vendido.');
  }
}

export interface PanelRow {
  contact: Contact;
  lastSale: Sale | null;
}

// Open contacts stay on the client's list this long, so a missed day can still be marked.
export const OPEN_WINDOW_MS = 7 * DAY_MS;

async function withLastSales(db: Db, rows: Contact[]): Promise<PanelRow[]> {
  if (!rows.length) return [];
  const all = await db
    .select()
    .from(sales)
    .where(inArray(sales.contactId, rows.map((r) => r.id)))
    .orderBy(desc(sales.soldAt));
  const last = new Map<number, Sale>();
  for (const s of all) if (!last.has(s.contactId)) last.set(s.contactId, s);
  return rows.map((contact) => ({ contact, lastSale: last.get(contact.id) ?? null }));
}

export const PAGE_SIZES = [15, 30, 50, 100] as const;
export const PAGE_SIZE = PAGE_SIZES[0];

/** The columns of the open list that can order it. */
export const SORT_FIELDS = ['contato', 'origem', 'etapa', 'data'] as const;
export type SortField = (typeof SORT_FIELDS)[number];
export type SortDir = 'asc' | 'desc';

export interface PanelQuery {
  /** Empty means the usual order: the newest contact first. */
  ordem?: SortField | '';
  dir?: SortDir | '';
  q?: string;
  page?: number;
  size?: number;
  origem?: Origem | '';
  /** Funnel stage id as text, "sem" for contacts without a stage, "" for all. */
  etapa?: string;
  /** Local "YYYY-MM-DD" bounds on the first message; empty means "the current list". */
  de?: string;
  ate?: string;
}

/** Search text, period and page number from a request, tolerant of junk. */
export function parsePanelQuery(raw: Record<string, unknown> = {}): Required<PanelQuery> {
  const n = Number(raw.pagina);
  const sz = Number(raw.por);
  // An inverted period ("de" after "ate") is read in the order the user meant.
  let de = isIsoDate(raw.de) ? raw.de : '';
  let ate = isIsoDate(raw.ate) ? raw.ate : '';
  if (de && ate && de > ate) [de, ate] = [ate, de];
  return {
    q: typeof raw.q === 'string' ? raw.q.trim().slice(0, 80) : '',
    page: Number.isInteger(n) && n > 0 ? n : 1,
    size: (PAGE_SIZES as readonly number[]).includes(sz) ? sz : PAGE_SIZE,
    origem: isOrigem(raw.origem) ? raw.origem : '',
    etapa: raw.etapa === 'sem' ? 'sem' : typeof raw.etapa === 'string' && /^[1-9]\d{0,9}$/.test(raw.etapa) ? raw.etapa : '',
    de,
    ate,
    ordem: (SORT_FIELDS as readonly unknown[]).includes(raw.ordem) ? (raw.ordem as SortField) : '',
    dir: raw.dir === 'asc' || raw.dir === 'desc' ? raw.dir : '',
  };
}

// The origins in the order of the names the store reads.
const ORIGEM_ORDER = [...ORIGENS].sort((a, b) => ORIGEM_LABEL[a].localeCompare(ORIGEM_LABEL[b], 'pt-BR'));

/** The order of the open list. It is applied before the page is cut, so it holds across pages. */
function openOrder(ordem: SortField | '', dir: SortDir | '') {
  const newest = desc(contacts.firstMessageAt);
  if (!ordem) return [newest];
  const by = dir === 'desc' ? desc : asc;
  switch (ordem) {
    case 'contato':
      return [by(sql`coalesce(${contacts.name}, ${contacts.phone}) collate nocase`), newest];
    case 'origem':
      return [by(sql`case ${contacts.origem} ${sql.join(ORIGEM_ORDER.map((o, i) => sql`when ${o} then ${i}`), sql` `)} end`), newest];
    case 'etapa': {
      // By the place of the stage in the funnel; a contact without one goes last either way.
      const position = sql`(select ${funnelStages.position} from ${funnelStages} where ${funnelStages.id} = ${contacts.stageId})`;
      return [sql`${position} is null`, by(position), newest];
    }
    case 'data':
      return [by(contacts.firstMessageAt)];
  }
}

function listFilters(client: Client, query: PanelQuery, now: number) {
  const startOfToday = fromLocal(localDate(now, client.timezone), client.timezone);
  const q = (query.q ?? '').trim();
  const digits = q.replace(/\D/g, '');
  const search = q
    ? or(like(contacts.name, `%${q}%`), digits ? like(contacts.phone, `%${digits}%`) : undefined)
    : undefined;
  const origemFilter = query.origem ? eq(contacts.origem, query.origem) : undefined;
  const etapaFilter = query.etapa === 'sem' ? isNull(contacts.stageId) : query.etapa ? eq(contacts.stageId, Number(query.etapa)) : undefined;
  // Both narrow every list the same way, so a marked contact stays findable.
  const origem = and(origemFilter, etapaFilter);
  // A period is an explicit request for old days: it replaces the 7-day window and today's ledger,
  // and it cuts by the date of contact (the first message), the same date the lists are ordered by.
  const de = query.de || '';
  const ate = query.ate || '';
  const periodo = de || ate ? and(
    de ? gte(contacts.firstMessageAt, fromLocal(de, client.timezone)) : undefined,
    ate ? lt(contacts.firstMessageAt, fromLocal(addDays(ate, 1), client.timezone)) : undefined,
  ) : undefined;
  const open = and(
    eq(contacts.clientId, client.id),
    eq(contacts.status, 'aberto'),
    // A contact marked open again (or migrated from the old "orçamento") counts from that mark too.
    periodo ?? gte(sql`max(${contacts.lastMessageAt}, ${contacts.statusAt})`, now - OPEN_WINDOW_MS),
    search,
    origem,
  );
  return { startOfToday, q, de, ate, search, origem, periodo, open };
}

/** The "open contacts" condition of the list for these filters; the list and the new-contact count share it. */
export function openFilter(client: Client, query: PanelQuery, now: number) {
  return listFilters(client, query, now).open;
}

/** Open contacts that match the list filters and first wrote after `since`: what the list would gain on a reload. */
export async function countNewContacts(db: Db, client: Client, query: PanelQuery, since: number, now = Date.now()): Promise<number> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(contacts)
    .where(and(openFilter(client, query, now), gt(contacts.firstMessageAt, since)));
  return n;
}

export async function listPanel(db: Db, client: Client, now = Date.now(), query: PanelQuery = {}) {
  const { startOfToday, q, de, ate, search, origem, periodo, open } = listFilters(client, query, now);
  const [{ total }] = await db.select({ total: count() }).from(contacts).where(open);
  const size = query.size ?? PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, query.page ?? 1), pages);
  const pendentes = await db
    .select()
    .from(contacts)
    .where(open)
    .orderBy(...openOrder(query.ordem ?? '', query.dir ?? ''))
    .limit(size)
    .offset((page - 1) * size);
  const resolvidos = await db
    .select()
    .from(contacts)
    .where(
      // The search box and the origem filter narrow every list, so a marked contact stays findable.
      and(
        eq(contacts.clientId, client.id),
        inArray(contacts.status, ['vendeu', 'nao_comprou']),
        periodo ?? gte(contacts.statusAt, startOfToday),
        search,
        origem,
      ),
    )
    .orderBy(periodo ? desc(contacts.firstMessageAt) : desc(contacts.statusAt));
  const stages = await db
    .select()
    .from(funnelStages)
    .where(eq(funnelStages.clientId, client.id))
    .orderBy(asc(funnelStages.position), asc(funnelStages.id));
  return {
    stages,
    pendentes: await withLastSales(db, pendentes),
    resolvidos: await withLastSales(db, resolvidos),
    total,
    page,
    pages,
    size,
    q,
    origem: query.origem ?? '',
    etapa: query.etapa ?? '',
    de,
    ate,
    // Only when the store chose one.
    ...(query.ordem ? { sort: { ordem: query.ordem, dir: query.dir || ('asc' as const) } } : {}),
  };
}

/** True once the store has ever received a contact; tells a first-run list from a finished one. */
export async function hasAnyContact(db: Db, clientId: number): Promise<boolean> {
  const row = await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.clientId, clientId)).limit(1);
  return row.length > 0;
}

export async function getPanelRow(db: Db, clientId: number, contactId: number): Promise<PanelRow | null> {
  const contact = await db.query.contacts.findFirst({
    where: and(eq(contacts.id, contactId), eq(contacts.clientId, clientId)),
  });
  if (!contact) return null;
  return (await withLastSales(db, [contact]))[0]!;
}

async function requireContact(db: Db, clientId: number, contactId: number): Promise<Contact> {
  const contact = await db.query.contacts.findFirst({
    where: and(eq(contacts.id, contactId), eq(contacts.clientId, clientId)),
  });
  if (!contact) throw new PanelError('Contato não encontrado');
  return contact;
}

/** Panel writes take the database write lock up front, so another process waits instead of failing on a stale snapshot. */
const WRITE = { behavior: 'immediate' } as const;

export async function markSold(
  db: Db,
  clientId: number,
  contactId: number,
  valorCentavos: number,
  userId: number,
  now = Date.now(),
): Promise<void> {
  await requireContact(db, clientId, contactId);
  db.transaction((tx) => {
    // Read inside the write lock: a second mark (double click, two tabs) finds the sale already there.
    const current = tx.select({ status: contacts.status }).from(contacts).where(eq(contacts.id, contactId)).get();
    if (current?.status === 'vendeu') throw new AlreadySoldError();
    tx.insert(sales)
      .values({ clientId, contactId, valorCentavos, soldAt: now, marcadoPor: userId, createdAt: now, updatedAt: now })
      .run();
    keepMark(tx, contactId, now);
    tx.update(contacts).set({ status: 'vendeu', statusAt: now }).where(eq(contacts.id, contactId)).run();
  }, WRITE);
}

export async function markNotBought(db: Db, clientId: number, contactId: number, now = Date.now()): Promise<void> {
  await requireContact(db, clientId, contactId);
  db.transaction((tx) => {
    // A stale tab must not mark over a sale: the reopen that follows would keep it, and a new mark would add a second.
    const current = tx.select({ status: contacts.status }).from(contacts).where(eq(contacts.id, contactId)).get();
    if (current?.status === 'vendeu') throw new AlreadySoldError();
    keepMark(tx, contactId, now);
    tx.update(contacts).set({ status: 'nao_comprou', statusAt: now }).where(eq(contacts.id, contactId)).run();
  }, WRITE);
}

/** Undoes "vendeu" / "não comprou". A sale already sent to Google Ads can only be fixed by the admin. */
export async function reopen(db: Db, clientId: number, contactId: number, now = Date.now()): Promise<void> {
  const contact = await requireContact(db, clientId, contactId);
  if (contact.status === 'aberto') return;
  if (contact.status === 'vendeu') {
    const [sale] = await db
      .select()
      .from(sales)
      .where(eq(sales.contactId, contactId))
      .orderBy(desc(sales.soldAt))
      .limit(1);
    if (sale?.exportadaEm) throw new PanelError('Essa venda já foi enviada ao Google Ads. Peça a correção ao gestor.');
    db.transaction((tx) => {
      if (sale) tx.delete(sales).where(eq(sales.id, sale.id)).run();
      keepMark(tx, contactId, now);
      tx.update(contacts).set({ status: 'aberto', statusAt: now }).where(eq(contacts.id, contactId)).run();
    }, WRITE);
    return;
  }
  db.transaction((tx) => {
    keepMark(tx, contactId, now);
    tx.update(contacts).set({ status: 'aberto', statusAt: now }).where(eq(contacts.id, contactId)).run();
  }, WRITE);
}

export function isOrigem(v: unknown): v is Origem {
  return typeof v === 'string' && (ORIGENS as readonly string[]).includes(v);
}

/** The client may only reclassify contacts without a tracked click; the admin may override any. */
export async function setOrigem(
  db: Db,
  clientId: number,
  contactId: number,
  origem: Origem,
  opts: { overrideTracked: boolean },
): Promise<void> {
  const contact = await requireContact(db, clientId, contactId);
  if (contact.clickId && !opts.overrideTracked) throw new PanelError('A origem desse contato veio do rastreio.');
  await db.update(contacts).set({ origem }).where(eq(contacts.id, contactId));
}
