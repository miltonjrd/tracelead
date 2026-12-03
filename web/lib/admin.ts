// The first reading of an admin screen, by the same services the api reads with.
import { storesView } from '../../src/services/adminView.js';
import type { Route } from '../app/admin/routes.js';
import { db } from './db.js';

export async function readScreen(route: Route): Promise<unknown> {
  if (route.tela === 'novo') return null;
  return storesView(db());
}
