import { countNewContacts, parsePanelQuery } from '../../../../../../src/services/panel.js';
import { json, storeFromRequest } from '../../../../../lib/api.js';
import { db } from '../../../../../lib/db.js';

/** How many contacts arrived after `desde` under the filters of the list: the number alone, no name or phone. */
export async function GET(req: Request) {
  const client = await storeFromRequest(req);
  if (client instanceof Response) return client;
  const params = new URL(req.url).searchParams;
  const since = Number(params.get('desde'));
  if (!(since > 0)) return json({ novos: 0 });
  return json({ novos: await countNewContacts(db(), client, parsePanelQuery(Object.fromEntries(params)), since) });
}
