import { connection } from 'next/server.js';
import { db } from '../../../lib/db.js';

export default async function WhatsAppPage() {
  await connection();
  const rows = await db().query.clients.findMany();
  return <main>{rows.length}</main>;
}
