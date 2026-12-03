// The first reading of an admin screen, by the same services the api reads with.
import { findStore, reportView, storesView } from '../../src/services/adminView.js';
import type { Route } from '../app/admin/routes.js';
import { db } from './db.js';

/** Undefined when the address names a store that does not exist. */
export async function readScreen(route: Route): Promise<unknown> {
  if (route.tela === 'novo') return null;
  if (route.tela === 'lojas') return storesView(db());
  const client = await findStore(db(), route.id);
  return client && reportView(db(), client, route.semana);
}
