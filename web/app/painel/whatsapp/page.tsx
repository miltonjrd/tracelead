import { requireStore } from '../../../lib/session.js';

export default async function WhatsAppPage() {
  const client = await requireStore();
  return (
    <main data-store={client.id}>
      <h1>WhatsApp</h1>
    </main>
  );
}
