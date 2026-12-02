import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { clients, type Client } from '../db/schema.js';
import QRCode from 'qrcode';
import { SessionLimitError, type WhatsAppSessions } from '../services/whatsappSessions.js';
import { page } from '../views/layout.js';
import { panelNav } from '../views/panel.js';
import { connectionHealth } from '../services/connectionHealth.js';
import { whatsappPage, whatsappStatus } from '../views/whatsapp.js';
import { isHtmx, requireRole } from './auth.js';
import { dismissWait, hasAlert, overdueLeads } from '../services/waits.js';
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
