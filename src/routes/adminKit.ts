import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { clients, type Client } from '../db/schema.js';

type ClientReq = FastifyRequest<{ Params: { cid: string } }>;

/** Loading the client of the admin addresses Fastify still answers (the CSV and the audio), which are files. */
export function adminKit(db: Db) {
  async function loadClient(req: ClientReq, reply: FastifyReply): Promise<Client | null> {
    const id = Number(req.params.cid);
    const client = Number.isInteger(id) ? await db.query.clients.findFirst({ where: eq(clients.id, id) }) : undefined;
    if (!client) {
      reply.code(404).send('Cliente não encontrado');
      return null;
    }
    return client;
  }

  return { loadClient };
}
