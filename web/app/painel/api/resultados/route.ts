import { loadResults } from '../../../../../src/services/resultsDto.js';
import { json, storeFromRequest } from '../../../../lib/api.js';
import { db } from '../../../../lib/db.js';

/** The results of the period the address asks for; the store comes only from the session. */
export async function GET(req: Request) {
  const client = await storeFromRequest(req);
  if (client instanceof Response) return client;
  return json(await loadResults(db(), client, Object.fromEntries(new URL(req.url).searchParams)));
}
