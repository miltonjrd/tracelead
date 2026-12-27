import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { clients, type Client } from '../db/schema.js';
import type { WhatsAppSessions } from '../services/whatsappSessions.js';
import { requireRole } from './auth.js';
import { dismissWait, overdueLeads } from '../services/waits.js';
import { alertFeed } from '../services/alertFeed.js';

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
    return alertFeed(await overdueLeads(db, client, now), connected(client), now);
  });

  app.post('/painel/sem-resposta/:id/dispensar', async (req: ContactReq, reply) => {
    const client = await currentClient(req);
    const found = await dismissWait(db, client.id, Number(req.params.id), Number(req.body?.ate));
    if (!found) return reply.code(404).send('Contato não encontrado');
    const now = Date.now();
    return alertFeed(await overdueLeads(db, client, now), connected(client), now);
  });
}
