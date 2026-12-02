import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { clients, type Client } from '../db/schema.js';
import { parseMoney } from '../lib/format.js';
import {
  getPanelRow,
  hasAnyContact,
  isOrigem,
  listPanel,
  parsePanelQuery,
  markNotBought,
  markSold,
  PanelError,
  reopen,
  setOrigem,
} from '../services/panel.js';
import { actionMessage } from '../services/panelView.js';
import QRCode from 'qrcode';
import { SessionLimitError, type WhatsAppSessions } from '../services/whatsappSessions.js';
import { attendanceReport } from '../services/attendance.js';
import { resolveResultsPeriod, resultsReport } from '../services/results.js';
import { addDays, fromLocal, localDate } from '../lib/time.js';
import { page } from '../views/layout.js';
import { resultsPage } from '../views/results.js';
import { avisoRegion, contactCard, contactLists, ledgerRow, panelNav, panelPage } from '../views/panel.js';
import {
  createStage,
  createTemplateStages,
  deleteStage,
  listStages,
  listStagesWithCounts,
  moveStage,
  parseStageId,
  renameStage,
  setContactStage,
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

  /** Search, period and page of the list the user is looking at; marks re-render it from the page's own URL. */
  function listQuery(req: FastifyRequest) {
    const current = req.headers['hx-current-url'];
    if (typeof current === 'string') {
      try {
        const sp = new URL(current).searchParams;
        return parsePanelQuery(Object.fromEntries(sp));
      } catch {
        /* fall through */
      }
    }
    return parsePanelQuery((req.query ?? {}) as Record<string, unknown>);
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

  app.get('/painel', async (req, reply) => {
    const client = await currentClient(req);
    const now = Date.now();
    const data = await listPanel(db, client, now, listQuery(req));
    const waiting = hasAlert(client) ? alertBlock(await overdueLeads(db, client, now), connected(client), now) : null;
    return reply.type('text/html').send(page({ title: 'Contatos', user: req.user, nav: await nav(client, 'contatos'), body: panelPage(data, client, now, sessions.status(client.id), await hasAnyContact(db, client.id), await connectionHealth(db, client, sessions.status(client.id), sessions.lastEventAt(client.id)), waiting) }));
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

  /** HTMX gets the re-rendered card; a plain form post (no JS) goes back to the list. */
  function action(
    path: string,
    run: (client: Client, contactId: number, req: ContactReq) => Promise<string | void>,
    opts: { moves?: boolean; undoable?: boolean } = {},
  ) {
    app.post(path, async (req: ContactReq, reply: FastifyReply) => {
      const client = await currentClient(req);
      const contactId = Number(req.params.id);
      let error: string | undefined;
      let message: string | void = undefined;
      try {
        message = await run(client, contactId, req);
      } catch (err) {
        if (!(err instanceof PanelError)) throw err;
        error = err.message;
      }
      if (!isHtmx(req)) return reply.redirect('/painel', 303);
      if (opts.moves && !error) {
        // The mark moved the contact between lists: re-render both lists (and counts) and announce it.
        const now = Date.now();
        const data = await listPanel(db, client, now, listQuery(req));
        const status = sessions.status(client.id);
        const off = client.whatsappMode === 'baileys' && status.state !== 'conectado';
        const lists = contactLists(data, client, now, { movedId: contactId, whatsappOff: off });
        const aviso = avisoRegion(message || undefined, true, opts.undoable ? contactId : undefined).value.replace(
          '<p ',
          '<p hx-swap-oob="true" ',
        );
        return reply
          .header('HX-Retarget', '#painel-lista')
          .header('HX-Reswap', 'outerHTML')
          .type('text/html')
          .send(lists.value + aviso);
      }
      const row = await getPanelRow(db, client.id, contactId);
      if (!row) return reply.code(404).send('Contato não encontrado');
      const stages = await listStages(db, client.id);
      const body =
        row.contact.status === 'aberto'
          ? contactCard(row, client, Date.now(), error, false, stages).value
          : ledgerRow(row, client, error, false, stages).value;
      // A card swap that succeeded (origin change) still reports, so focus and screen readers are not left behind.
      const aviso =
        !error && message
          ? avisoRegion(message, true).value.replace('<p ', '<p hx-swap-oob="true" ')
          : '';
      return reply.type('text/html').send(body + aviso);
    });
  }

  action('/painel/contatos/:id/venda', async (client, id, req) => {
    const cents = parseMoney(req.body?.valor);
    if (cents === null) throw new PanelError('Digite o valor da venda, por exemplo 150 ou 1.250,90.');
    await markSold(db, client.id, id, cents, req.user!.id);
    return actionMessage('venda', { centavos: cents, currency: client.currency });
  }, { moves: true, undoable: true });
  action('/painel/contatos/:id/nao-comprou', async (client, id) => {
    await markNotBought(db, client.id, id);
    return actionMessage('nao-comprou');
  }, { moves: true, undoable: true });
  action('/painel/contatos/:id/reabrir', async (client, id) => {
    await reopen(db, client.id, id);
    return actionMessage('reabrir');
  }, { moves: true });
  action('/painel/contatos/:id/etapa', async (client, id, req) => {
    await setContactStage(db, client.id, id, parseStageId(req.body?.etapa));
  });
  action('/painel/contatos/:id/origem', async (client, id, req) => {
    const origem = req.body?.origem;
    if (!isOrigem(origem) || origem === 'anuncio') throw new PanelError('Origem inválida');
    await setOrigem(db, client.id, id, origem, { overrideTracked: false });
    return actionMessage('origem');
  });
}
