import { and, eq } from 'drizzle-orm';
import type { Db } from '../src/db/client.js';
import { clients, contacts, conversationMessages, conversations, type Client, type ContactStatus } from '../src/db/schema.js';

export const MIN = 60_000;
const ALWAYS = JSON.stringify(Array.from({ length: 7 }, () => ({ start: '00:00', end: '23:59' })));

/** A store with the alert on: Baileys, "Só horários" and, unless given, business hours around the clock. */
export async function alertStore(db: Db, client: Client, set: Partial<typeof clients.$inferInsert> = {}): Promise<Client> {
  const [row] = await db
    .update(clients)
    .set({ whatsappMode: 'baileys', conversationMode: 'metrics', businessHours: ALWAYS, ...set })
    .where(eq(clients.id, client.id))
    .returning();
  return row!;
}

export type Msg = [sender: 'c' | 'l', at: number];
let seq = 0;

/** A contact plus its recorded conversation, with messages at absolute times. */
export async function addLead(
  db: Db,
  client: Client,
  msgs: Msg[],
  opts: { name?: string | null; status?: ContactStatus; statusAt?: number } = {},
): Promise<{ contactId: number; conversationId: number; phone: string }> {
  const phone = `+55119${String(++seq).padStart(8, '0')}`;
  const sorted = [...msgs].sort((a, b) => a[1] - b[1]);
  const first = sorted[0]![1];
  const [contact] = await db
    .insert(contacts)
    .values({
      clientId: client.id,
      phone,
      name: opts.name === undefined ? `Lead ${seq}` : opts.name,
      firstMessageAt: first,
      lastMessageAt: sorted[sorted.length - 1]![1],
      origem: 'anuncio',
      status: opts.status ?? 'aberto',
      statusAt: opts.statusAt ?? first,
    })
    .returning();
  const [conv] = await db
    .insert(conversations)
    .values({
      clientId: client.id,
      phone,
      startedBy: sorted[0]![0] === 'c' ? 'cliente' : 'loja',
      startedAt: first,
      firstClientAt: sorted.find((m) => m[0] === 'c')?.[1] ?? null,
      lastMessageAt: first,
      lastSender: 'cliente',
    })
    .returning();
  for (const m of sorted) await addMessage(db, client, conv!.id, m);
  return { contactId: contact!.id, conversationId: conv!.id, phone };
}

/** One more message on a recorded conversation, keeping its "last" columns as the recorder does. */
export async function addMessage(db: Db, client: Client, conversationId: number, [s, at]: Msg): Promise<void> {
  const sender = s === 'c' ? ('cliente' as const) : ('loja' as const);
  await db.insert(conversationMessages).values({ conversationId, clientId: client.id, waId: `w${++seq}`, sender, sentAt: at, kind: 'texto' });
  await db
    .update(conversations)
    .set({ lastMessageAt: at, lastSender: sender })
    .where(and(eq(conversations.id, conversationId), eq(conversations.clientId, client.id)));
}
