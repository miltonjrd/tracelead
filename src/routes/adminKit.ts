import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { clients, type Client } from '../db/schema.js';
import type { SafeHtml } from '../lib/html.js';
import { adminNav, clientListPage } from '../views/admin.js';
import { page } from '../views/layout.js';
import { countLeads, overdueByStore } from '../services/waits.js';

type Section = Parameters<typeof adminNav>[1];
type ClientReq = FastifyRequest<{ Params: { cid: string } }>;

/** The pieces every admin screen of a client shares: the page frame with the client menu, and loading the client. */
export function adminKit(db: Db) {
  async function render(req: FastifyRequest, reply: FastifyReply, client: Client, section: Section, title: string, body: SafeHtml) {
    const all = await db.select().from(clients);
    const waiting = countLeads(await overdueByStore(db, all));
    return reply.type('text/html').send(page({ title, user: req.user, nav: adminNav(client, section, all.length, waiting), body }));
  }

  async function loadClient(req: ClientReq, reply: FastifyReply): Promise<Client | null> {
    const id = Number(req.params.cid);
    const client = Number.isInteger(id) ? await db.query.clients.findFirst({ where: eq(clients.id, id) }) : undefined;
    if (!client) {
      reply.code(404).type('text/html').send(page({ title: 'Não encontrado', user: req.user, body: clientListPage(await db.select().from(clients)) }));
      return null;
    }
    return client;
  }

  return { render, loadClient };
}
