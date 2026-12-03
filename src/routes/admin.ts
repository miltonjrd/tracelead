import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { type Client } from '../db/schema.js';
import type { SafeHtml } from '../lib/html.js';
import { syncAdSpend } from '../jobs/adSpend.js';
import type { FetchLike } from '../jobs/googleAds.js';
import { runBackup } from '../jobs/backup.js';
import { runJob } from '../jobs/runs.js';
import { exportFileCsv } from '../services/exports.js';
import { exportsView, formFields, generateExport, markImported, saveAnalysisForm, saveGoogleAdsForm, SYSTEM_MESSAGES, systemConnection, systemView } from '../services/adminSystemView.js';
import {
  adminNav,
  exportsPage,
  systemPage,
} from '../views/admin.js';
import type { WhatsAppSessions } from '../services/whatsappSessions.js';
import { flash, page } from '../views/layout.js';
import type { ContentStore } from '../services/conversations/contentStore.js';
import { adminKit } from './adminKit.js';
import { countLeads } from '../services/waits.js';
import { waitingStores } from '../services/adminView.js';
import { adminWaitingBlock } from '../views/alerts.js';
import { requireRole } from './auth.js';
import { resolveConversionNames } from '../services/googleAdsSettings.js';
import { setClientActive } from '../services/accounts.js';

type Section = Parameters<typeof adminNav>[1];
type Req = FastifyRequest<{
  Params: { cid: string; id?: string; arquivo?: string };
  Querystring: Record<string, string | undefined>;
  Body: Record<string, string | undefined>;
}>;

// Only the fixed texts can be asked for by ?ok= / ?erro=, so the query string can't inject arbitrary messages.
const MESSAGES: Record<string, string> = SYSTEM_MESSAGES;

export async function adminRoutes(
  app: FastifyInstance,
  opts: { db: Db; config: Config; sessions: WhatsAppSessions; fetchImpl?: FetchLike; contentStore?: ContentStore | null },
) {
  const { db, config, sessions } = opts;
  const contentStore = opts.contentStore ?? null;
  app.addHook('preHandler', requireRole('admin'));

  const { render, loadClient } = adminKit(db);

  function messages(req: Req): SafeHtml | '' {
    const ok = req.query.ok && MESSAGES[req.query.ok];
    const erro = req.query.erro && MESSAGES[req.query.erro];
    return erro ? flash('erro', erro) : flash('ok', ok);
  }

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

  app.get('/admin/c/:cid/exportacoes', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const body = exportsPage(await exportsView(db, config, client), messages(req));
    return render(req, reply, client, 'exportacoes', 'Exportações', body);
  });

  app.post('/admin/c/:cid/exportacoes', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const done = generateExport(db, client, req.body?.tipo);
    if (!done) return reply.code(400).send('Tipo inválido');
    return reply.redirect(`/admin/c/${client.id}/exportacoes?ok=${done.chave}`, 303);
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

  app.post('/admin/c/:cid/exportacoes/:arquivo/importado', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    await markImported(db, client, req.params.arquivo ?? '');
    return reply.redirect(`/admin/c/${client.id}/exportacoes?ok=importado`, 303);
  });

  async function systemBody(req: Req, client: Client, refused?: { error: string; values: Record<string, string | undefined> }) {
    const data = await systemView(db, config, client, await systemConnection(db, client, sessions, contentStore));
    return systemPage(data, refused ? flash('erro', refused.error) : messages(req), refused?.values);
  }

  app.get('/admin/c/:cid/sistema', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    return render(req, reply, client, 'sistema', 'Sistema', await systemBody(req, client));
  });

  app.post('/admin/c/:cid/sistema/conversas', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const b = req.body ?? {};
    const result = await saveAnalysisForm(db, contentStore, client, formFields(b), { username: req.user!.username });
    if (!result.ok) {
      reply.code(400);
      return render(req, reply, client, 'sistema', 'Sistema', await systemBody(req, client, { error: result.erro, values: b }));
    }
    return reply.redirect(`/admin/c/${client.id}/sistema?ok=${result.chave}`, 303);
  });

  app.post('/admin/c/:cid/sistema/whatsapp/desconectar', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    await sessions.disconnect(client.id);
    return reply.redirect(`/admin/c/${client.id}/sistema?ok=whatsappDesconectado`, 303);
  });

  app.post('/admin/c/:cid/sistema/backup', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const r = await runJob(db, 'backup', null, () => runBackup(db, config));
    return reply.redirect(`/admin/c/${client.id}/sistema?${r.ok ? 'ok=job' : 'erro=jobErro'}`, 303);
  });

  app.post('/admin/c/:cid/sistema/google-ads', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const done = await saveGoogleAdsForm(db, client, formFields(req.body ?? {}));
    return reply.redirect(`/admin/c/${client.id}/sistema?ok=${done.chave}`, 303);
  });

  app.post('/admin/c/:cid/sistema/gasto', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const r = await runJob(db, 'ad_spend', client.id, () => syncAdSpend(db, config, client, { fetchImpl: opts.fetchImpl }));
    return reply.redirect(`/admin/c/${client.id}/sistema?${r.ok ? 'ok=job' : 'erro=jobErro'}`, 303);
  });
}
