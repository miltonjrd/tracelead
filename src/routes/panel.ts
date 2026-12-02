import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { clients, type Client } from '../db/schema.js';
import { PanelError } from '../services/panel.js';
import QRCode from 'qrcode';
import { SessionLimitError, type WhatsAppSessions } from '../services/whatsappSessions.js';
import { attendanceReport } from '../services/attendance.js';
import { resolveResultsPeriod, resultsReport } from '../services/results.js';
import { addDays, fromLocal, localDate } from '../lib/time.js';
import { page } from '../views/layout.js';
import { resultsPage } from '../views/results.js';
import { panelNav } from '../views/panel.js';
import {
  createStage,
  createTemplateStages,
  deleteStage,
  listStagesWithCounts,
  moveStage,
  renameStage,
} from '../services/funnel.js';
import { funnelPage } from '../views/funnel.js';
import { connectionHealth } from '../services/connectionHealth.js';
import { whatsappPage, whatsappStatus } from '../views/whatsapp.js';
import { isHtmx, requireRole } from './auth.js';
import { countOverdueWaits, dismissWait, hasAlert, overdueLeads } from '../services/waits.js';
import { alertBadge, alertBlock, alertFeed } from '../views/alerts.js';

type ContactReq = FastifyRequest<{ Params: { id: string }; Body: Record<string, string | undefined> }>;

export async function panelRoutes(app: FastifyInstance, opts: { db: Db; sessions: WhatsAppSessions }): Promise<void> {
  const { db, sessions } = opts;
  app.addHook('preHandler', requireRole('client'));

  async function currentClient(req: FastifyRequest): Promise<Client> {
    const client = await db.query.clients.findFirst({ where: eq(clients.id, req.user!.clientId!) });
    if (!client) throw new Error('Usuário sem cliente');
    return client;
  }

  const connected = (client: Client) => sessions.status(client.id).state === 'conectado';

  /** The menu of every panel page, with the number of overdue leads where the store has the alert. */
  async function nav(client: Client, active: Parameters<typeof panelNav>[0]) {
    return panelNav(active, hasAlert(client) ? (await overdueLeads(db, client)).length : null);
  }

  app.get('/painel/sem-resposta', async (req) => {
    const client = await currentClient(req);
    const now = Date.now();
    const feed = alertFeed(await overdueLeads(db, client, now), connected(client), now);
    return hasAlert(client) ? feed : { ...feed, blockHtml: '' };
  });

  app.post('/painel/sem-resposta/:id/dispensar', async (req: ContactReq, reply) => {
    const client = await currentClient(req);
    const found = await dismissWait(db, client.id, Number(req.params.id), Number(req.body?.ate));
    if (!found) return reply.code(404).send('Contato não encontrado');
    const wantsJson = /application\/json/.test(String(req.headers.accept ?? ''));
    if (!wantsJson && !isHtmx(req)) return reply.redirect('/painel', 303);
    const now = Date.now();
    const leads = await overdueLeads(db, client, now);
    if (wantsJson && !isHtmx(req)) return alertFeed(leads, connected(client), now);
    return reply.type('text/html').send(alertBlock(leads, connected(client), now).value + alertBadge(leads.length, true).value);
  });

  app.get('/painel/resultados', async (req, reply) => {
    const client = await currentClient(req);
    const period = resolveResultsPeriod((req.query ?? {}) as Record<string, string | undefined>, localDate(Date.now(), client.timezone));
    const report = await resultsReport(db, client, period);
    const range = { from: fromLocal(period.de, client.timezone), to: fromLocal(addDays(period.ate, 1), client.timezone) };
    // Attendance only for stores that record conversations; with the analysis off there is nothing to show.
    const attendance = client.conversationMode === 'off' ? null : await attendanceReport(db, client, range);
    const overdue = await countOverdueWaits(db, client, range);
    return reply.type('text/html').send(page({ title: 'Resultados', user: req.user, nav: await nav(client, 'resultados'), body: resultsPage(report, client, period, attendance, overdue) }));
  });

  // Funnel management: plain form posts that redirect back, so it works without JS.
  async function renderFunnel(
    req: FastifyRequest,
    reply: FastifyReply,
    opts: { error?: { id: number; message: string }; formError?: string; ok?: string; draft?: string; code?: number } = {},
  ) {
    const client = await currentClient(req);
    const stages = await listStagesWithCounts(db, client.id);
    return reply
      .code(opts.code ?? 200)
      .type('text/html')
      .send(page({ title: 'Funil', user: req.user, nav: await nav(client, 'funil'), body: funnelPage(stages, opts) }));
  }

  app.get('/painel/funil', async (req, reply) => renderFunnel(req, reply));

  type StageReq = FastifyRequest<{ Params: { id: string }; Body: Record<string, string | undefined> }>;
  function stageAction(
    path: string,
    run: (client: Client, stageId: number, req: StageReq) => Promise<string | void>,
  ) {
    app.post(path, async (req: StageReq, reply: FastifyReply) => {
      const client = await currentClient(req);
      const stageId = Number(req.params.id);
      try {
        const ok = await run(client, stageId, req);
        return renderFunnel(req, reply, { ok: ok || undefined });
      } catch (err) {
        if (!(err instanceof PanelError)) throw err;
        return renderFunnel(req, reply, { error: { id: stageId, message: err.message }, code: 400 });
      }
    });
  }
  stageAction('/painel/funil/:id/renomear', async (client, id, req) => {
    await renameStage(db, client.id, id, req.body?.nome);
    return 'Etapa renomeada.';
  });
  stageAction('/painel/funil/:id/subir', (client, id) => moveStage(db, client.id, id, 'up'));
  stageAction('/painel/funil/:id/descer', (client, id) => moveStage(db, client.id, id, 'down'));
  stageAction('/painel/funil/:id/excluir', async (client, id) => {
    const released = await deleteStage(db, client.id, id);
    return released ? `Etapa excluída. ${released} ${released === 1 ? 'contato ficou' : 'contatos ficaram'} sem etapa.` : 'Etapa excluída.';
  });

  app.post('/painel/funil', async (req: FastifyRequest<{ Body: Record<string, string | undefined> }>, reply) => {
    const client = await currentClient(req);
    try {
      const stage = await createStage(db, client.id, req.body?.nome);
      return renderFunnel(req, reply, { ok: `Etapa “${stage.name}” criada.` });
    } catch (err) {
      if (!(err instanceof PanelError)) throw err;
      return renderFunnel(req, reply, { formError: err.message, draft: req.body?.nome, code: 400 });
    }
  });
  app.post('/painel/funil/modelo', async (req, reply) => {
    const client = await currentClient(req);
    await createTemplateStages(db, client.id);
    return renderFunnel(req, reply, { ok: 'Modelo criado. Renomeie, reordene ou exclua as etapas como quiser.' });
  });

  /** Current connection state of the store's own client; the QR comes out as inline SVG. */
  async function connection(client: Client, error?: string) {
    const status = sessions.status(client.id);
    const qrSvg = status.state === 'aguardando_qr' ? await QRCode.toString(status.qr, { type: 'svg', margin: 0 }) : undefined;
    const health = await connectionHealth(db, client, status, sessions.lastEventAt(client.id));
    return { status, qrSvg, error, health };
  }

  app.get('/painel/whatsapp', async (req, reply) => {
    const client = await currentClient(req);
    const { status, qrSvg, health } = await connection(client);
    return reply.type('text/html').send(page({ title: 'WhatsApp', user: req.user, nav: await nav(client, 'whatsapp'), body: whatsappPage(client, status, qrSvg, health) }));
  });

  app.get('/painel/whatsapp/estado', async (req, reply) => {
    const client = await currentClient(req);
    const { status, qrSvg, health } = await connection(client);
    return reply.type('text/html').send(whatsappStatus(client, status, qrSvg, undefined, health).value);
  });

  function whatsappAction(path: string, run: (client: Client) => Promise<void>) {
    app.post(path, async (req, reply) => {
      const client = await currentClient(req);
      let error: string | undefined;
      try {
        if (client.whatsappMode === 'baileys') await run(client);
      } catch (err) {
        if (!(err instanceof SessionLimitError)) throw err;
        error = err.message;
      }
      if (!isHtmx(req) && !error) return reply.redirect('/painel/whatsapp', 303);
      const { status, qrSvg, health } = await connection(client, error);
      if (isHtmx(req)) return reply.type('text/html').send(whatsappStatus(client, status, qrSvg, error, health).value);
      return reply.type('text/html').send(page({ title: 'WhatsApp', user: req.user, nav: await nav(client, 'whatsapp'), body: whatsappPage(client, status, qrSvg, health) }));
    });
  }
  whatsappAction('/painel/whatsapp/conectar', (client) => sessions.connect(client.id));
  whatsappAction('/painel/whatsapp/desconectar', (client) => sessions.disconnect(client.id));

}
