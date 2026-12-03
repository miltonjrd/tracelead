import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import Fastify, { type FastifyReply, type FastifyRequest, type FastifyServerOptions } from 'fastify';
import type { Db } from './db/client.js';
import { clients, contacts, type Client } from './db/schema.js';
import type { ContentStore } from './services/conversations/contentStore.js';
import { ignoreContact } from './services/conversations/lifecycle.js';
import { SessionLimitError, type WhatsAppSessions } from './services/whatsappSessions.js';

export interface InternalApiDeps {
  token: string;
  db: Db;
  sessions: WhatsAppSessions;
  /** Where the text and audio of the chats live; only this process opens it. */
  contentStore?: ContentStore | null;
  logger?: FastifyServerOptions['logger'];
}

const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Lets the Next app reach what lives only in this process: the WhatsApp sessions and the conversation
 * archive. It listens on its own port, which the proxy never points to.
 */
export function buildInternalApi({ token, db, sessions, contentStore = null, logger = false }: InternalApiDeps) {
  const app = Fastify({ logger });
  const expected = digest(`Bearer ${token}`);

  app.addHook('onRequest', async (req, reply) => {
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) {
      return reply.code(401).send({ error: 'não autorizado' });
    }
  });

  type Req = FastifyRequest<{ Params: { clientId: string } }>;
  function route(method: 'GET' | 'POST', path: string, run?: (clientId: number) => Promise<void>) {
    app.route({
      method,
      url: `/internal/whatsapp/:clientId${path}`,
      handler: async (req: Req, reply: FastifyReply) => {
        const client = await db.query.clients.findFirst({ where: eq(clients.id, Number(req.params.clientId)) });
        if (!client) return reply.code(404).send({ error: 'cliente não encontrado' });
        try {
          if (run && client.whatsappMode === 'baileys') await run(client.id);
        } catch (err) {
          if (!(err instanceof SessionLimitError)) throw err;
          return reply.code(409).send({ error: err.message });
        }
        return { status: sessions.status(client.id), lastEventAt: sessions.lastEventAt(client.id) ?? null };
      },
    });
  }
  route('GET', '');
  route('POST', '/conectar', (id) => sessions.connect(id));
  route('POST', '/desconectar', (id) => sessions.disconnect(id));

  type StoreReq = FastifyRequest<{ Params: { clientId: string }; Body: { contatoId?: unknown } | undefined }>;
  /** A command about one store; `run` answers false when what it names does not exist. */
  function storeRoute(path: string, run: (client: Client, body: { contatoId?: unknown }) => Promise<boolean | void>) {
    app.post(`/internal/lojas/:clientId/${path}`, async (req: StoreReq, reply) => {
      const client = await db.query.clients.findFirst({ where: eq(clients.id, Number(req.params.clientId)) });
      if (!client) return reply.code(404).send({ error: 'cliente não encontrado' });
      if ((await run(client, req.body ?? {})) === false) return reply.code(404).send({ error: 'contato não encontrado' });
      return { ok: true };
    });
  }
  storeRoute('pausar', async (client) => sessions.pause(client.id));
  // Only a store that is active and uses the QR code has a session to reopen.
  storeRoute('retomar', async (client) => {
    if (client.active && client.whatsappMode === 'baileys') await sessions.resume(client.id);
  });
  storeRoute('ignorar', async (client, { contatoId }) => {
    const contact = Number.isInteger(contatoId)
      ? await db.query.contacts.findFirst({ where: and(eq(contacts.id, contatoId as number), eq(contacts.clientId, client.id)) })
      : undefined;
    if (!contact) return false;
    await ignoreContact({ db, store: contentStore }, client.id, contact.phone);
  });

  return app;
}

/** Without a token the API stays off: nothing listens. */
export async function startInternalApi(deps: InternalApiDeps & { port: number; host: string }) {
  if (!deps.token) return null;
  const app = buildInternalApi(deps);
  await app.listen({ port: deps.port, host: deps.host });
  return app;
}
