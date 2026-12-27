import { formatDateBr, localDate } from '../../../../../src/lib/time.js';
import { json, storeFromRequest } from '../../../../lib/api.js';
import { connectionChip } from '../../../../lib/connection.js';
import { config, db } from '../../../../lib/db.js';
import { askWorker } from '../../../../lib/worker.js';

/** What the header keeps up to date: the store's day and, for Baileys, the state of the connection. */
export async function GET(req: Request) {
  const client = await storeFromRequest(req);
  if (client instanceof Response) return client;
  const chip = client.whatsappMode === 'baileys' ? await connectionChip(db(), client, await askWorker(config().internalApi, client.id)) : null;
  return json({ data: formatDateBr(localDate(Date.now(), client.timezone)), chip });
}
