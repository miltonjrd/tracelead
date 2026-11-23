import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { addDays, fromLocal, isIsoDate, localDate } from '../lib/time.js';
import { attendanceReport } from '../services/attendance.js';
import { flash } from '../views/layout.js';
import { attendancePage, type Period } from '../views/conversations.js';
import { adminKit } from './adminKit.js';
import { requireRole } from './auth.js';

type Req = FastifyRequest<{ Params: { cid: string; id?: string }; Querystring: Record<string, string | undefined>; Body: Record<string, string | undefined> }>;

/** Default window: the last 30 days including today. */
function resolvePeriod(query: Record<string, string | undefined>, today: string): { period: Period; error: boolean } {
  const preset = (atalho: Period['atalho'], de: string, ate: string) => ({ period: { de, ate, atalho }, error: false });
  if (query.atalho === 'ontem') return preset('ontem', addDays(today, -1), addDays(today, -1));
  if (query.atalho === '7') return preset('7', addDays(today, -6), today);
  if (query.atalho === '30') return preset('30', addDays(today, -29), today);
  if (isIsoDate(query.de) && isIsoDate(query.ate)) {
    if (query.de <= query.ate) return { period: { de: query.de, ate: query.ate, atalho: null }, error: false };
    return { ...preset('30', addDays(today, -29), today), error: true };
  }
  return preset('30', addDays(today, -29), today);
}

export async function conversationRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;
  app.addHook('preHandler', requireRole('admin'));
  const { render, loadClient } = adminKit(db);

  app.get('/admin/c/:cid/atendimento', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const { period, error } = resolvePeriod(req.query, localDate(Date.now(), client.timezone));
    const range = { from: fromLocal(period.de, client.timezone), to: fromLocal(addDays(period.ate, 1), client.timezone) };
    const report = await attendanceReport(db, client, range);
    const msg = error ? flash('erro', 'A data inicial vem depois da final. Mostrando os últimos 30 dias.') : '';
    return render(req, reply, client, 'atendimento', 'Atendimento', attendancePage(report, client, period, msg));
  });
}
