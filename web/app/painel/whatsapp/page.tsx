import QRCode from 'qrcode';
import { connectionHealth } from '../../../../src/services/connectionHealth.js';
import { config, db } from '../../../lib/db.js';
import { requireStore } from '../../../lib/session.js';
import { healthLine, screenModel } from '../../../lib/view.js';
import { askWorker } from '../../../lib/worker.js';
import { WhatsAppStatus } from './status.js';

export default async function WhatsAppPage() {
  const client = await requireStore();
  const reply = client.whatsappMode === 'baileys' ? await askWorker(config().internalApi, client.id) : null;
  const status = reply?.kind === 'ok' ? reply.status : null;
  const qrSvg = status?.state === 'aguardando_qr' ? await QRCode.toString(status.qr, { type: 'svg', margin: 0, width: 264 }) : null;
  const health = status ? await connectionHealth(db(), client, status, reply?.kind === 'ok' ? reply.lastEventAt : undefined) : [];

  return (
    <main data-store={client.id}>
      <h1>WhatsApp</h1>
      <WhatsAppStatus model={screenModel(client.whatsappMode, reply)} qrSvg={qrSvg} health={health.map(healthLine)} />
    </main>
  );
}
