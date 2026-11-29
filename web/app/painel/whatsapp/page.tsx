import { connection } from 'next/server.js';
import { requireStore } from '../../../lib/session.js';

export default async function WhatsAppPage() {
  await connection();
  const client = await requireStore();
  return (
    <main data-store={client.id}>
      <h1>WhatsApp</h1>
    </main>
  );
}
