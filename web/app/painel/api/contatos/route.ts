import { hasAnyContact, listPanel, parsePanelQuery } from '../../../../../src/services/panel.js';
import { toPanelDto } from '../../../../../src/services/panelView.js';
import { json, storeFromRequest } from '../../../../lib/api.js';
import { db } from '../../../../lib/db.js';

/** The list, with the filters of the address read by the rule of `listPanel`; the store comes only from the session. */
export async function GET(req: Request) {
  const client = await storeFromRequest(req);
  if (client instanceof Response) return client;
  const query = parsePanelQuery(Object.fromEntries(new URL(req.url).searchParams));
  const now = Date.now();
  const data = await listPanel(db(), client, now, query);
  return json(toPanelDto(data, client, now, { hasContacts: await hasAnyContact(db(), client.id) }));
}
