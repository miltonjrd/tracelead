import { and, desc, eq, gte } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { clicks, clients, contacts, users, type Client } from '../db/schema.js';
import { parseMoney } from '../lib/format.js';
import type { SafeHtml } from '../lib/html.js';
import { DAY_MS, fromLocal, isIsoDate, localDate, weekStart } from '../lib/time.js';
import { syncAdSpend } from '../jobs/adSpend.js';
import type { FetchLike } from '../jobs/googleAds.js';
import { runBackup } from '../jobs/backup.js';
import { recentRuns, runJob } from '../jobs/runs.js';
import { createExportFile, exportFileCsv, exportStats, listExportFiles, markFileImported } from '../services/exports.js';
import { isOrigem, PanelError, setOrigem } from '../services/panel.js';
import { lastSpendDate, weeklyReport } from '../services/report.js';
import { deleteSale, listSales, updateSale } from '../services/sales.js';
import {
  adminNav,
  adminWaitingNav,
  clientCreatedPage,
  clientListPage,
  newClientPage,
  contactsPage,
  exportsPage,
  reportPage,
  salesPage,
  systemPage,
} from '../views/admin.js';
import { connectionHealth } from '../services/connectionHealth.js';
import type { WhatsAppSessions } from '../services/whatsappSessions.js';
import { flash, page } from '../views/layout.js';
import type { ContentStore } from '../services/conversations/contentStore.js';
import { hoursFromForm, recordingSummary, saveConversationSettings, SETTINGS_ERRORS } from '../services/conversations/settings.js';
import { ignoreContact } from '../services/conversations/lifecycle.js';
import { adminKit } from './adminKit.js';
import { countLeads, hasAlert, overdueByStore } from '../services/waits.js';
import { adminWaitingBlock, adminWaitingPage } from '../views/alerts.js';
import { requireRole } from './auth.js';
import { clearGoogleAdsSettings, clientGoogleAdsConfigured, ownGoogleAds, resolveConversionNames, saveGoogleAdsSettings } from '../services/googleAdsSettings.js';
import { createClient, createUser, generatePassword, setClientActive, updateClient } from '../services/accounts.js';

type Section = Parameters<typeof adminNav>[1];
type Req = FastifyRequest<{
  Params: { cid: string; id?: string; arquivo?: string };
  Querystring: Record<string, string | undefined>;
  Body: Record<string, string | undefined>;
}>;

// Fixed texts for ?ok= / ?erro=, so the query string can't inject arbitrary messages.
const MESSAGES: Record<string, string> = {
  origem: 'Origem atualizada.',
  venda: 'Venda atualizada.',
  excluida: 'Venda excluída.',
  arquivo: 'Arquivo gerado. Baixe e envie no Google Ads.',
  vazio: 'Não há nada pronto para exportar.',
  importado: 'Arquivo marcado como importado.',
  job: 'Concluído. Veja o resultado na tabela.',
  jobErro: 'Falhou. Veja o detalhe na tabela.',
  whatsappDesconectado: 'WhatsApp desconectado.',
  googleAdsSalvo: 'Configuração do Google Ads salva.',
  googleAdsLimpo: 'Configuração própria removida; o cliente volta a usar o padrão do servidor.',
  ignorado: 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.',
  conversasSalvas: 'Análise de conversas salva. O novo modo vale para as mensagens a partir de agora.',
  conversasApagadas: 'Análise de conversas salva. O texto e os áudios guardados desta loja foram apagados.',
};

const SIXTY_DAYS = 60 * DAY_MS;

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

  app.get('/admin', async (req: Req, reply) => {
    const list = await db.select().from(clients).orderBy(clients.name);
    if (list.length === 1 && !req.query.todos) return reply.redirect(`/admin/c/${list[0]!.id}`, 303);
    return reply.type('text/html').send(page({ title: 'Clientes', user: req.user, body: clientListPage(list) }));
  });

  const connected = (client: Client) => sessions.status(client.id).state === 'conectado';

  async function waitingNow(now: number) {
    const stores = await db.select().from(clients).orderBy(clients.name);
    return { stores, groups: await overdueByStore(db, stores, now) };
  }

  app.get('/admin/sem-resposta', async (req: Req, reply) => {
    const now = Date.now();
    const { stores, groups } = await waitingNow(now);
    const body = adminWaitingPage(adminWaitingBlock(groups, connected, now), stores.filter((c) => c.active && !hasAlert(c)));
    return reply.type('text/html').send(page({ title: 'Sem resposta', user: req.user, nav: adminWaitingNav(countLeads(groups)), body }));
  });

  app.get('/admin/sem-resposta/estado', async () => {
    const now = Date.now();
    const { groups } = await waitingNow(now);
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

  app.get('/admin/novo', async (req: Req, reply) =>
    reply.type('text/html').send(page({ title: 'Novo cliente', user: req.user, body: newClientPage() })),
  );

  app.post('/admin/novo', async (req: Req, reply) => {
    const b = req.body ?? {};
    const values = {
      name: b.name?.trim(),
      timezone: b.timezone?.trim(),
      adsCustomerId: b.adsCustomerId?.trim(),
      whatsappMode: b.whatsappMode,
      username: b.username?.trim().toLowerCase(),
    };
    const fail = (message: string) =>
      reply.code(400).type('text/html').send(page({ title: 'Novo cliente', user: req.user, body: newClientPage(values, flash('erro', message)) }));
    if (!values.name) return fail('Informe o nome do cliente.');
    if (values.username) {
      if (await db.query.users.findFirst({ where: eq(users.username, values.username) })) return fail('Esse usuário já existe.');
    }
    let client: Client;
    try {
      client = await createClient(db, {
        name: values.name,
        timezone: values.timezone || undefined,
        googleAdsCustomerId: values.adsCustomerId || null,
        whatsappMode: values.whatsappMode || undefined,
      });
    } catch (err) {
      return fail((err as Error).message);
    }
    let login: { username: string; password: string } | null = null;
    if (values.username) {
      const password = generatePassword();
      await createUser(db, { username: values.username, password, role: 'client', clientId: client.id, mustChangePassword: true });
      login = { username: values.username, password };
    }
    return reply
      .header('Cache-Control', 'no-store')
      .type('text/html')
      .send(page({ title: 'Cliente criado', user: req.user, body: clientCreatedPage(client, config.baseUrl, login) }));
  });

  app.get('/admin/c/:cid', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const today = localDate(Date.now(), client.timezone);
    const current = weekStart(today);
    const start = isIsoDate(req.query.semana) ? weekStart(req.query.semana) : current;
    const report = await weeklyReport(db, client, start > current ? current : start);
    const body = reportPage(report, client, await lastSpendDate(db, client.id), report.start === current);
    return render(req, reply, client, 'relatorio', 'Relatório', body);
  });

  app.get('/admin/c/:cid/contatos', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const filtro = req.query.filtro === 'todos' ? 'todos' : 'desconhecida';
    const rows = await db
      .select({ contact: contacts, gclid: clicks.gclid })
      .from(contacts)
      .leftJoin(clicks, eq(clicks.id, contacts.clickId))
      .where(
        and(
          eq(contacts.clientId, client.id),
          gte(contacts.firstMessageAt, Date.now() - SIXTY_DAYS),
          filtro === 'desconhecida' ? eq(contacts.origem, 'desconhecida') : undefined,
        ),
      )
      .orderBy(desc(contacts.firstMessageAt));
    return render(req, reply, client, 'contatos', 'Contatos', contactsPage(rows, client, filtro, messages(req)));
  });

  app.post('/admin/c/:cid/contatos/:id/ignorar', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const contact = await db.query.contacts.findFirst({ where: and(eq(contacts.id, Number(req.params.id)), eq(contacts.clientId, client.id)) });
    if (!contact) return reply.redirect(`/admin/c/${client.id}/contatos`, 303);
    await ignoreContact({ db, store: contentStore }, client.id, contact.phone);
    return reply.redirect(`/admin/c/${client.id}/contatos?ok=ignorado`, 303);
  });

  app.post('/admin/c/:cid/contatos/:id/origem', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const origem = req.body?.origem;
    if (!isOrigem(origem)) return reply.code(400).send('Origem inválida');
    await setOrigem(db, client.id, Number(req.params.id), origem, { overrideTracked: true });
    const back = req.headers.referer?.includes('filtro=todos') ? 'todos' : 'desconhecida';
    return reply.redirect(`/admin/c/${client.id}/contatos?filtro=${back}&ok=origem`, 303);
  });

  async function salesView(req: Req, reply: FastifyReply, client: Client, msg: SafeHtml | '') {
    const rows = await listSales(db, client.id, Date.now() - SIXTY_DAYS);
    return render(req, reply, client, 'vendas', 'Vendas', salesPage(rows, client, msg));
  }

  app.get('/admin/c/:cid/vendas', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    return salesView(req, reply, client, messages(req));
  });

  app.post('/admin/c/:cid/vendas/:id', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const b = req.body ?? {};
    const valor = parseMoney(b.valor);
    const validTime = typeof b.hora === 'string' && /^\d{2}:\d{2}$/.test(b.hora);
    try {
      if (valor === null) throw new PanelError('Valor inválido.');
      if (!isIsoDate(b.data) || !validTime) throw new PanelError('Data ou hora inválida.');
      await updateSale(db, client, Number(req.params.id), {
        valorCentavos: valor,
        soldAt: fromLocal(b.data, client.timezone, b.hora),
        phone: b.telefone ?? '',
      });
    } catch (err) {
      if (!(err instanceof PanelError)) throw err;
      reply.code(422);
      return salesView(req, reply, client, flash('erro', err.message));
    }
    return reply.redirect(`/admin/c/${client.id}/vendas?ok=venda`, 303);
  });

  app.post('/admin/c/:cid/vendas/:id/excluir', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    try {
      await deleteSale(db, client.id, Number(req.params.id));
    } catch (err) {
      if (!(err instanceof PanelError)) throw err;
      reply.code(404);
      return salesView(req, reply, client, flash('erro', err.message));
    }
    return reply.redirect(`/admin/c/${client.id}/vendas?ok=excluida`, 303);
  });

  app.get('/admin/c/:cid/exportacoes', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const body = exportsPage(
      exportStats(db, client.id),
      await listExportFiles(db, client.id),
      client,
      resolveConversionNames(config, client),
      messages(req),
    );
    return render(req, reply, client, 'exportacoes', 'Exportações', body);
  });

  app.post('/admin/c/:cid/exportacoes', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const tipo = req.body?.tipo;
    if (tipo !== 'lead' && tipo !== 'venda') return reply.code(400).send('Tipo inválido');
    const file = createExportFile(db, client, tipo);
    return reply.redirect(`/admin/c/${client.id}/exportacoes?ok=${file ? 'arquivo' : 'vazio'}`, 303);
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
    await markFileImported(db, client.id, req.params.arquivo ?? '');
    return reply.redirect(`/admin/c/${client.id}/exportacoes?ok=importado`, 303);
  });

  async function systemBody(req: Req, client: Client, form?: { error: string; values: Record<string, string | undefined> }) {
    return systemPage({
      client,
      baseUrl: config.baseUrl,
      metaConfigured: { appSecret: Boolean(config.meta.appSecret), verifyToken: Boolean(config.meta.verifyToken) },
      googleAds: {
        configured: clientGoogleAdsConfigured(config, client),
        own: ownGoogleAds(client),
        clientId: client.googleAdsClientId ?? '',
        loginCustomerId: client.googleAdsLoginCustomerId ?? '',
        conversionNames: resolveConversionNames(config, client),
        ownConversionNames: { lead: client.conversionNameLead ?? '', venda: client.conversionNameVenda ?? '' },
        defaults: { clientId: config.googleAds.clientId, loginCustomerId: config.googleAds.loginCustomerId },
      },
      whatsapp: sessions.status(client.id),
      whatsappHealth: await connectionHealth(db, client, sessions.status(client.id), sessions.lastEventAt(client.id)),
      backups: await recentRuns(db, 'backup', null),
      spendRuns: await recentRuns(db, 'ad_spend', client.id),
      conversation: {
        keyConfigured: contentStore !== null,
        summary: await recordingSummary(db, client.id),
        retentionRuns: await recentRuns(db, 'retention', null),
        form,
      },
      msg: form ? flash('erro', form.error) : messages(req),
    });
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
    const hours = hoursFromForm(b);
    const result = await saveConversationSettings(
      db,
      contentStore,
      client,
      { mode: b.modo, consent: Boolean(b.aceite), confirmWipe: Boolean(b.apagar), alertMinutes: b.prazo, hours },
      { username: req.user!.username },
    );
    if (!result.ok) {
      reply.code(400);
      return render(req, reply, client, 'sistema', 'Sistema', await systemBody(req, client, { error: result.error, values: b }));
    }
    return reply.redirect(`/admin/c/${client.id}/sistema?ok=${result.wiped ? 'conversasApagadas' : 'conversasSalvas'}`, 303);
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
    const b = req.body ?? {};
    if (b.limpar) {
      await clearGoogleAdsSettings(db, client.id);
      return reply.redirect(`/admin/c/${client.id}/sistema?ok=googleAdsLimpo`, 303);
    }
    await saveGoogleAdsSettings(db, client.id, {
      developerToken: b.developerToken,
      clientId: b.clientId,
      clientSecret: b.clientSecret,
      refreshToken: b.refreshToken,
      loginCustomerId: b.loginCustomerId,
      conversionNameLead: b.conversionNameLead,
      conversionNameVenda: b.conversionNameVenda,
    });
    await updateClient(db, client.id, { googleAdsCustomerId: b.customerId ?? '' });
    return reply.redirect(`/admin/c/${client.id}/sistema?ok=googleAdsSalvo`, 303);
  });

  app.post('/admin/c/:cid/sistema/gasto', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const r = await runJob(db, 'ad_spend', client.id, () => syncAdSpend(db, config, client, { fetchImpl: opts.fetchImpl }));
    return reply.redirect(`/admin/c/${client.id}/sistema?${r.ok ? 'ok=job' : 'erro=jobErro'}`, 303);
  });
}
