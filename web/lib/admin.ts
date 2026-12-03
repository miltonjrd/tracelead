// The first reading of an admin screen, by the same services the api reads with.
import { contactsView, findStore, reportView, salesView, storesView } from '../../src/services/adminView.js';
import type { Route } from '../app/admin/routes.js';
import { db } from './db.js';

/** Undefined when the address names a store that does not exist. */
export async function readScreen(route: Route): Promise<unknown> {
  if (route.tela === 'novo') return null;
  if (route.tela === 'lojas') return storesView(db());
  const client = await findStore(db(), route.id);
  if (!client) return undefined;
  if (route.tela === 'contatos') return contactsView(db(), client, route.filtro);
  if (route.tela === 'vendas') return salesView(db(), client);
  return reportView(db(), client, route.semana);
}
