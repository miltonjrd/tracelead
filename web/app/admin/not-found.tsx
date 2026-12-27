import { storesView } from '../../../src/services/adminView.js';
import { today } from '../../lib/connection.js';
import { config, db } from '../../lib/db.js';
import { requireAdmin } from '../../lib/session.js';
import { AdminApp } from './app.js';

/** An address of a store that does not exist answers 404 with the list of the ones that do. */
export default async function NotFound() {
  const admin = await requireAdmin();
  const { lojas } = await storesView(db());
  return <AdminApp lojas={lojas} usuario={admin.username} hoje={today(config().jobsTimezone)} espera={0} inicial={{ route: { tela: 'relatorio', id: '0', semana: null }, data: null, missing: true }} />;
}
