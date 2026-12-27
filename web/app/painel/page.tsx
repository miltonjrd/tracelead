import { hasAnyContact, listPanel, parsePanelQuery } from '../../../src/services/panel.js';
import { toPanelDto } from '../../../src/services/panelView.js';
import { config, db } from '../../lib/db.js';
import { requireStore } from '../../lib/session.js';
import { askWorker } from '../../lib/worker.js';
import { ContactsView } from './contacts-view.js';

export const metadata = { title: 'Contatos · TraceLead' };

/** The first reading of the list goes in the HTML, so the screen never paints empty. */
export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const client = await requireStore();
  const query = parsePanelQuery(await searchParams);
  const now = Date.now();
  const baileys = client.whatsappMode === 'baileys';
  // Asked beside the reading of the list: a worker that does not answer costs 3 s, never the list.
  const [reply, data, hasContacts] = await Promise.all([
    baileys ? askWorker(config().internalApi, client.id) : null,
    listPanel(db(), client, now, query),
    hasAnyContact(db(), client.id),
  ]);
  const state = reply?.kind === 'ok' ? reply.status.state : null;
  const off = state !== null && state !== 'conectado';
  // While (re)connecting the chip already says so; the "disconnected" alert would be wrong.
  const connecting = state === 'conectando' || state === 'reconectando' || state === 'aguardando_qr' || state === 'aguardando_codigo';
  const dados = toPanelDto(data, client, now, { hasContacts });
  return (
    <main className="panel-col" data-store={client.id}>
      <div className="page-head">
        <h1>Contatos</h1>
      </div>
      {off && !connecting && (
        <p className="flash flash-erro" role="alert">
          WhatsApp desconectado. Conecte para receber novos contatos
        </p>
      )}
      <ContactsView clientId={client.id} inicial={dados} whatsappOff={off} />
    </main>
  );
}
