import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { clients, type Client } from '../db/schema.js';
import type { WhatsAppSessions } from '../services/whatsappSessions.js';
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
}
