import { and, eq, ne } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contactPastMarks, contacts } from '../db/schema.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Call inside the transaction that changes a contact's status, before the change: it keeps the mark about to be lost. */
export function keepMark(tx: Tx, contactId: number, now: number): void {
  const marked = tx
    .select({ clientId: contacts.clientId, markedAt: contacts.statusAt })
    .from(contacts)
    .where(and(eq(contacts.id, contactId), ne(contacts.status, 'aberto')))
    .get();
  if (marked) tx.insert(contactPastMarks).values({ contactId, ...marked, endedAt: now }).run();
}
