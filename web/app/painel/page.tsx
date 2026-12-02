import type { Client } from '../../../src/db/schema.js';
import { formatDateBr, localDate } from '../../../src/lib/time.js';
import { connectionHealth } from '../../../src/services/connectionHealth.js';
import { hasAnyContact, listPanel, parsePanelQuery } from '../../../src/services/panel.js';
import { toPanelDto } from '../../../src/services/panelView.js';
import { config, db } from '../../lib/db.js';
import { requireStore } from '../../lib/session.js';
import { UNAVAILABLE_MESSAGE } from '../../lib/view.js';
import { askWorker, type WorkerReply } from '../../lib/worker.js';
import { ContactsView } from './contacts-view.js';
import { FilterMemory } from './filter-memory.js';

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
  const connecting = state === 'conectando' || state === 'reconectando' || state === 'aguardando_qr';
  const dados = toPanelDto(data, client, now, { hasContacts });
  return (
    <main className="panel-col" data-store={client.id}>
      <div className="page-head">
        <h1>{client.name}</h1>
        <p className="muted">{formatDateBr(localDate(now, client.timezone))}</p>
        {baileys && <ConnectionChip client={client} reply={reply} />}
      </div>
      {off && !connecting && (
        <p className="flash flash-erro" role="alert">
          WhatsApp desconectado. Conecte para receber novos contatos
        </p>
      )}
      <ContactsView inicial={dados} whatsappOff={off} />
      <FilterMemory clientId={client.id} filtros={dados.filtros} porPagina={dados.porPagina} />
    </main>
  );
}

/** The chip in the header; without an answer of the worker it says so and claims nothing about the connection. */
async function ConnectionChip({ client, reply }: { client: Client; reply: WorkerReply | null }) {
  if (reply?.kind !== 'ok') {
    return (
      <span className="chip chip-warn" role="status">
        {UNAVAILABLE_MESSAGE}
      </span>
    );
  }
  const { status } = reply;
  switch (status.state) {
    case 'conectado': {
      const health = await connectionHealth(db(), client, status, reply.lastEventAt);
      return health.length ? <span className="chip chip-warn">WhatsApp sem receber? Confira</span> : <span className="chip chip-ok">WhatsApp conectado</span>;
    }
    case 'conectando':
    case 'reconectando':
    case 'aguardando_qr':
      return <span className="chip chip-warn">WhatsApp conectando…</span>;
    default:
      return <span className="chip chip-error">WhatsApp desconectado</span>;
  }
}
