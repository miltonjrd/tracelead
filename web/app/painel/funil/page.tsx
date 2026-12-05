import { listStageDtos, MAX_STAGES, MAX_STAGE_NAME, TEMPLATE_STAGES } from '../../../../src/services/funnel.js';
import { db } from '../../../lib/db.js';
import { requireStore } from '../../../lib/session.js';
import { FunnelView } from './funnel-view.js';

export const metadata = { title: 'Funil · TraceLead' };

/** The first reading of the stages goes in the HTML, so the screen never paints empty. */
export default async function FunnelPage() {
  const client = await requireStore();
  const etapas = await listStageDtos(db(), client.id);
  return (
    <main className="panel-col" data-store={client.id}>
      <FunnelView inicial={etapas} limites={{ etapas: MAX_STAGES, nome: MAX_STAGE_NAME }} modelo={TEMPLATE_STAGES} />
    </main>
  );
}
