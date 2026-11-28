import { eq } from 'drizzle-orm';
import { openDb, type Db } from '../src/db/client.js';
import { adSpend, clicks, contacts, sales, type Client, type ContactStatus, type Origem } from '../src/db/schema.js';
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

export async function deleteSale(db: Db, id: number): Promise<void> {
  await db.delete(sales).where(eq(sales.id, id));
}
