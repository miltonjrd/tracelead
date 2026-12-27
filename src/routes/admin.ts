import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { waitingCount } from '../services/adminView.js';
import { exportFileCsv } from '../services/exports.js';
import { resolveConversionNames } from '../services/googleAdsSettings.js';
import { adminKit } from './adminKit.js';
import { requireRole } from './auth.js';

type Req = FastifyRequest<{ Params: { cid: string; arquivo?: string } }>;

export async function adminRoutes(app: FastifyInstance, opts: { db: Db; config: Config }) {
  const { db, config } = opts;
  app.addHook('preHandler', requireRole('admin'));

  const { loadClient } = adminKit(db);

  app.get('/admin/sem-resposta/estado', async (req: FastifyRequest<{ Querystring: { loja?: string } }>) => {
    const loja = Number(req.query.loja);
    return { count: await waitingCount(db, Date.now(), Number.isSafeInteger(loja) && loja > 0 ? loja : undefined) };
  });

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
