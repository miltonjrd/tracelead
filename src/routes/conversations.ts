import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { addDays, fromLocal, isIsoDate, localDate } from '../lib/time.js';
import { ORIGENS } from '../db/schema.js';
import { attendanceReport } from '../services/attendance.js';
import { drawConversations, listConversations, SITUATIONS, type ConversationFilters, type Situation } from '../services/conversationList.js';
import { flash } from '../views/layout.js';
import { attendancePage, conversationsPage, type ListForm, type Period } from '../views/conversations.js';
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

  app.get('/admin/c/:cid/conversas', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const q = req.query;
    const pick = <T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined => (allowed.includes(value as T) ? (value as T) : undefined);
    const de = isIsoDate(q.de) ? q.de : '';
    const ate = isIsoDate(q.ate) ? q.ate : '';
    const n = Math.min(50, Math.max(1, Math.floor(Number(q.n)) || 5));
    const filters: ConversationFilters = {
      from: de ? fromLocal(de, client.timezone) : undefined,
      to: ate ? fromLocal(addDays(ate, 1), client.timezone) : undefined,
      origem: pick(q.origem, ORIGENS),
      resultado: pick(q.resultado, ['aberto', 'vendeu', 'nao_comprou'] as const),
      situacao: pick<Situation>(q.situacao, SITUATIONS),
      ficha: pick(q.ficha, ['sem', 'com'] as const),
      q: (q.q ?? '').slice(0, 80),
    };
    const form: ListForm = { de, ate, origem: filters.origem ?? '', resultado: filters.resultado ?? '', situacao: filters.situacao ?? '', ficha: filters.ficha ?? '', q: filters.q ?? '', n };
    const drawn = q.acao === 'sortear';
    const pageNo = Math.floor(Number(q.pagina)) || 1;
    const result = drawn
      ? await drawConversations(db, client, filters, n).then((rows) => ({ rows, total: rows.length, pages: 1, page: 1 }))
      : await listConversations(db, client, filters, pageNo).then((r) => ({ ...r, page: Math.min(Math.max(1, pageNo), r.pages) }));
    return render(req, reply, client, 'conversas', 'Conversas', conversationsPage({ client, form, ...result, drawn }));
  });
}
