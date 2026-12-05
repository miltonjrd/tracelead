import { eq } from 'drizzle-orm';
import { deleteSale as deleteSaleService } from '../src/services/sales.js';
import { openDb, type Db } from '../src/db/client.js';
import { adSpend, clicks, clients, contacts, conversationMessages, conversations, sales, type Client, type ContactStatus, type Origem } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { fromLocal } from '../src/lib/time.js';

export const TZ = 'America/Sao_Paulo';
/** Noon of 2026-11-28 in the store's zone: the 7-day period is 2026-11-22 to 2026-11-28. */
export const NOW = fromLocal('2026-11-28', TZ, '12:00');

export function newDb(): Db {
  return openDb(':memory:');
}

export function newClient(db: Db, name = 'Loja A'): Promise<Client> {
  return createClient(db, { name });
}

let phoneSeq = 0;

/** A contact whose first message was at `day` 10:00 local; returns its id. */
export async function addContact(
  db: Db,
  client: Client,
  day: string,
  opts: { origem?: Origem; status?: ContactStatus; stageId?: number | null; clickId?: number | null; campanha?: string | null; name?: string | null } = {},
): Promise<number> {
  const at = fromLocal(day, client.timezone, '10:00');
  const [row] = await db
    .insert(contacts)
    .values({
      clientId: client.id,
      phone: `55119${String(++phoneSeq).padStart(8, '0')}`,
      name: opts.name ?? null,
      firstMessageAt: at,
      lastMessageAt: at,
      origem: opts.origem ?? 'anuncio',
      status: opts.status ?? 'aberto',
      statusAt: at,
      stageId: opts.stageId ?? null,
      clickId: opts.clickId ?? null,
      campanha: opts.campanha ?? null,
    })
    .returning();
  return row!.id;
}

/** A sale marked at `day` 15:00 local; returns its id. */
export async function addSale(db: Db, client: Client, contactId: number, day: string, valorCentavos: number): Promise<number> {
  const at = fromLocal(day, client.timezone, '15:00');
  const [row] = await db
    .insert(sales)
    .values({ clientId: client.id, contactId, valorCentavos, soldAt: at, createdAt: at, updatedAt: at })
    .returning();
  return row!.id;
}

export async function addClick(db: Db, client: Client, opts: { campaignId?: string | null; utmCampaign?: string | null } = {}): Promise<number> {
  const [row] = await db
    .insert(clicks)
    .values({
      clientId: client.id,
      ref: `R${Math.random().toString(36).slice(2, 8)}`,
      campaignId: opts.campaignId ?? null,
      utmCampaign: opts.utmCampaign ?? null,
      createdAt: NOW,
    })
    .returning();
  return row!.id;
}

export async function addSpend(db: Db, client: Client, day: string, campaignId: string, campaignName: string): Promise<void> {
  await db
    .insert(adSpend)
    .values({ clientId: client.id, date: day, campaignId, campaignName, costMicros: 12_340_000, clicks: 57, impressions: 4321, updatedAt: NOW });
}

/** Deletes a sale the way the admin's "Excluir" does, which also reopens a contact left with no sale. */
export async function deleteSale(db: Db, client: Client, id: number): Promise<void> {
  await deleteSaleService(db, client.id, id);
}

/** Turns the conversation recorder on for the store and returns the updated row. */
export async function setConversationMode(db: Db, client: Client, mode: 'off' | 'metrics' | 'content'): Promise<Client> {
  const [row] = await db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, client.id)).returning();
  return row!;
}

/** A recorded conversation: who spoke and when, offsets in minutes from `day` 10:00 local ('c' = client, 'l' = store). */
export async function addConversation(db: Db, client: Client, day: string, msgs: [sender: 'c' | 'l', minute: number][]): Promise<void> {
  const base = fromLocal(day, client.timezone, '10:00');
  const sorted = msgs.map(([s, m]) => [s, base + m * 60_000] as const).sort((a, b) => a[1] - b[1]);
  const firstClient = sorted.find((m) => m[0] === 'c');
  const last = sorted[sorted.length - 1]!;
  const phone = `55119${String(++phoneSeq).padStart(8, '0')}`;
  const [row] = await db
    .insert(conversations)
    .values({
      clientId: client.id,
      phone,
      startedBy: sorted[0]![0] === 'c' ? 'cliente' : 'loja',
      startedAt: sorted[0]![1],
      firstClientAt: firstClient ? firstClient[1] : null,
      lastMessageAt: last[1],
      lastSender: last[0] === 'c' ? 'cliente' : 'loja',
    })
    .returning();
  for (const [i, [s, at]] of sorted.entries()) {
    await db.insert(conversationMessages).values({
      conversationId: row!.id,
      clientId: client.id,
      waId: `${phone}-${i}`,
      sender: s === 'c' ? 'cliente' : 'loja',
      sentAt: at,
      kind: 'texto',
    });
  }
}
