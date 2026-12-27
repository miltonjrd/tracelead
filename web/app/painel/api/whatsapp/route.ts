import { json, storeFromRequest } from '../../../../lib/api.js';
import { headerState } from '../../../../lib/connection.js';
import { config, db } from '../../../../lib/db.js';

export async function GET(req: Request) {
  const client = await storeFromRequest(req);
  if (client instanceof Response) return client;
  return json(await headerState(db(), client, config().internalApi));
}
