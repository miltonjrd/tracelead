import { storesView } from '../../../src/services/adminView.js';
import { db } from '../../lib/db.js';
import { requireAdmin } from '../../lib/session.js';
import { AdminApp } from './app.js';

/** An address of a store that does not exist answers 404 with the list of the ones that do. */
export default async function NotFound() {
  const admin = await requireAdmin();
  return <AdminApp usuario={admin.username} espera={0} inicial={{ route: { tela: 'lojas', todos: true }, data: await storesView(db()), missing: true }} />;
}
