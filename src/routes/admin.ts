import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import type { Client } from '../db/schema.js';
import { setClientActive } from '../services/accounts.js';
import { waitingStores } from '../services/adminView.js';
import { exportFileCsv } from '../services/exports.js';
import { resolveConversionNames } from '../services/googleAdsSettings.js';
import { countLeads } from '../services/waits.js';
import type { WhatsAppSessions } from '../services/whatsappSessions.js';
import { adminWaitingBlock } from '../views/alerts.js';
import { adminKit } from './adminKit.js';
import { requireRole } from './auth.js';

type Req = FastifyRequest<{ Params: { cid: string; arquivo?: string } }>;

export async function adminRoutes(app: FastifyInstance, opts: { db: Db; config: Config; sessions: WhatsAppSessions }) {
  const { db, config, sessions } = opts;
  app.addHook('preHandler', requireRole('admin'));

  const { loadClient } = adminKit(db);

  const connected = (client: Client) => sessions.status(client.id).state === 'conectado';

  app.get('/admin/sem-resposta/estado', async () => {
    const now = Date.now();
    const { groups } = await waitingStores(db, now);
    return { count: countLeads(groups), blockHtml: adminWaitingBlock(groups, connected, now).value };
  });

  for (const active of [false, true]) {
    app.post(`/admin/c/:cid/${active ? 'ativar' : 'desativar'}`, async (req: Req, reply) => {
      const client = await loadClient(req, reply);
      if (!client) return;
      await setClientActive(db, client.id, active);
      if (!active) sessions.pause(client.id);
      else if (client.whatsappMode === 'baileys') await sessions.resume(client.id);
      return reply.redirect('/admin?todos=1', 303);
    });
  }

  app.get('/admin/c/:cid/exportacoes/:arquivo', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const arquivo = req.params.arquivo ?? '';
    const csv = await exportFileCsv(db, client, arquivo, resolveConversionNames(config, client));
    if (!csv) return reply.code(404).send('Arquivo não encontrado');
    return reply
      .type('text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${arquivo.replace(/[^\w.-]/g, '_')}"`)
      .send(csv);
  });
}
