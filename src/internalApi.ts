import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import Fastify, { type FastifyReply, type FastifyRequest, type FastifyServerOptions } from 'fastify';
import type { Db } from './db/client.js';
import { clients, contacts, type Client } from './db/schema.js';
import type { Config } from './config.js';
import { syncAdSpend } from './jobs/adSpend.js';
import { runBackup } from './jobs/backup.js';
import type { FetchLike } from './jobs/googleAds.js';
import { runJob } from './jobs/runs.js';
import { pairingPhone } from './lib/brPhone.js';
import { formFields, saveAnalysisForm, systemConnection } from './services/adminSystemView.js';
import { conversationScreen, endConversation } from './services/conversationContent.js';
import type { ContentStore } from './services/conversations/contentStore.js';
import { ignoreContact } from './services/conversations/lifecycle.js';
import { SessionLimitError, type WhatsAppSessions } from './services/whatsappSessions.js';

export interface InternalApiDeps {
  token: string;
  db: Db;
  sessions: WhatsAppSessions;
  /** Where the text and audio of the chats live; only this process opens it. */
  contentStore?: ContentStore | null;
  /** Needed by the commands that run a job: backup and ad spend. */
  config?: Config;
  fetchImpl?: FetchLike;
  logger?: FastifyServerOptions['logger'];
}

const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Lets the Next app reach what lives only in this process: the WhatsApp sessions and the conversation
 * archive. It listens on its own port, which the proxy never points to.
 */
export function buildInternalApi({ token, db, sessions, contentStore = null, config, fetchImpl, logger = false }: InternalApiDeps) {
  const app = Fastify({ logger });
  const expected = digest(`Bearer ${token}`);

  // Chat text goes through here: no answer of this API may be kept.
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) {
      return reply.code(401).send({ error: 'não autorizado' });
    }
  });

  type Req = FastifyRequest<{ Params: { clientId: string }; Body: { telefone?: unknown } | undefined }>;
  function route(method: 'GET' | 'POST', path: string, run?: (clientId: number, body: { telefone?: unknown }) => Promise<void>) {
    app.route({
      method,
      url: `/internal/whatsapp/:clientId${path}`,
      handler: async (req: Req, reply: FastifyReply) => {
        const client = await db.query.clients.findFirst({ where: eq(clients.id, Number(req.params.clientId)) });
        if (!client) return reply.code(404).send({ error: 'cliente não encontrado' });
        try {
          if (run && client.whatsappMode === 'baileys') await run(client.id, req.body ?? {});
        } catch (err) {
          if (!(err instanceof SessionLimitError)) throw err;
          return reply.code(409).send({ error: err.message });
        }
        return { status: sessions.status(client.id), lastEventAt: sessions.lastEventAt(client.id) ?? null };
      },
    });
  }
  route('GET', '');
  route('POST', '/conectar', async (id, { telefone }) => {
    // The number travels only in this body, and only to ask for a pairing code.
    const pairPhone = telefone === undefined ? undefined : pairingPhone(telefone);
    if (pairPhone === null) throw Object.assign(new Error('telefone inválido'), { statusCode: 400 });
    await sessions.connect(id, pairPhone === undefined ? {} : { pairPhone });
  });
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

  type ScreenReq = FastifyRequest<{ Params: { clientId: string; id?: string }; Querystring: { pagina?: string }; Body: { campos?: Record<string, unknown>; usuario?: unknown } | undefined }>;
  /** Something about one store; `run` answers undefined when what the address names does not exist. */
  function storeAnswer(method: 'GET' | 'POST', path: string, run: (client: Client, req: ScreenReq) => Promise<object | undefined>) {
    app.route({
      method,
      url: `/internal/lojas/:clientId/${path}`,
      handler: async (req: ScreenReq, reply: FastifyReply) => {
        const client = await db.query.clients.findFirst({ where: eq(clients.id, Number(req.params.clientId)) });
        if (!client) return reply.code(404).send({ error: 'cliente não encontrado' });
        return (await run(client, req)) ?? reply.code(404).send({ error: 'conversa não encontrada' });
      },
    });
  }
  storeAnswer('GET', 'sistema', (client) => systemConnection(db, client, sessions, contentStore));
  storeAnswer('GET', 'conversas/:id', async (client, req) => (await conversationScreen(db, contentStore, client, req.params.id!, req.query.pagina)) ?? undefined);
  for (const action of ['limpar', 'ignorar'] as const) {
    storeAnswer('POST', `conversas/:id/${action}`, async (client, req) => ((await endConversation(db, contentStore, client, req.params.id!, action)) ? { ok: true } : undefined));
  }
  // Saved here because leaving "Conteúdo" erases from the conversation archive.
  storeAnswer('POST', 'analise', async (client, req) => {
    const { campos, usuario } = req.body ?? {};
    if (typeof usuario !== 'string' || !usuario) throw Object.assign(new Error('usuário não informado'), { statusCode: 400 });
    return { ok: true, resultado: await saveAnalysisForm(db, contentStore, client, formFields(campos ?? {}), { username: usuario }) };
  });
  if (config) {
    // `ok` says the command was carried out; `concluido` says how the job ended, which its table details.
    storeAnswer('POST', 'backup', async () => ({ ok: true, concluido: (await runJob(db, 'backup', null, () => runBackup(db, config))).ok }));
    storeAnswer('POST', 'gasto', async (client) => ({ ok: true, concluido: (await runJob(db, 'ad_spend', client.id, () => syncAdSpend(db, config, client, { fetchImpl }))).ok }));
  }

  return app;
}

/** Without a token the API stays off: nothing listens. */
export async function startInternalApi(deps: InternalApiDeps & { port: number; host: string }) {
  if (!deps.token) return null;
  const app = buildInternalApi(deps);
  await app.listen({ port: deps.port, host: deps.host });
  return app;
}
