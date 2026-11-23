import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import type { Client } from '../db/schema.js';
import { addDays, fromLocal, isIsoDate, localDate } from '../lib/time.js';
import { LEAD_QUALITIES, OPTION_KINDS, ORIGENS, RATINGS, type LeadQuality, type OptionKind, type Rating } from '../db/schema.js';
import { conversations as conversationsTable } from '../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { attendanceReport } from '../services/attendance.js';
import { drawConversations, listConversations, SITUATIONS, type ConversationFilters, type Situation } from '../services/conversationList.js';
import { conversationAudio, conversationDetail } from '../services/conversationView.js';
import { clearConversation, ignoreContact } from '../services/conversations/lifecycle.js';
import type { ContentStore } from '../services/conversations/contentStore.js';
import { html } from '../lib/html.js';
import { flash, page } from '../views/layout.js';
import { addOption, conversationHasSale, hideOption, listOptions, loadNote, renameOption, saveNote, usageByOption, type NoteInput, type NoteView } from '../services/readingNotes.js';
import { scoreNote } from '../services/readingScore.js';
import { readingReport } from '../services/readingReport.js';
import { attendancePage, conversationPage, readingsPage, conversationsPage, readingOptionsPage, type ListForm, type Period } from '../views/conversations.js';
import { adminKit } from './adminKit.js';
import { requireRole } from './auth.js';

type Req = FastifyRequest<{ Params: { cid: string; id?: string }; Querystring: Record<string, string | undefined>; Body: Record<string, string | undefined> }>;

// Fixed texts for ?ok=, so the query string can't inject arbitrary messages.
const CONVERSATION_MESSAGES: Record<string, string> = {
  opcaoAdicionada: 'Item adicionado.',
  opcaoRenomeada: 'Item renomeado.',
  opcaoOculta: 'Item oculto. As fichas já feitas continuam com ele.',
  opcaoMostrada: 'Item de volta nas novas fichas.',
  fichaSalva: 'Ficha salva.',
  limpa: 'Conversa limpa: o texto e os áudios foram apagados e o número não será mais registrado.',
  ignorada: 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.',
};

/** Default window: the last 30 days including today. */
function resolvePeriod(query: Record<string, string | undefined>, today: string): { period: Period; error: boolean } {
  const preset = (atalho: Period['atalho'], de: string, ate: string) => ({ period: { de, ate, atalho }, error: false });
  if (query.atalho === 'ontem') return preset('ontem', addDays(today, -1), addDays(today, -1));
  if (query.atalho === '7') return preset('7', addDays(today, -6), today);
  if (query.atalho === '30') return preset('30', addDays(today, -29), today);
  if (isIsoDate(query.de) && isIsoDate(query.ate)) {
    if (query.de <= query.ate) return { period: { de: query.de, ate: query.ate, atalho: null }, error: false };
    return { ...preset('30', addDays(today, -29), today), error: true };
  }
  return preset('30', addDays(today, -29), today);
}

export async function conversationRoutes(app: FastifyInstance, opts: { db: Db; contentStore?: ContentStore | null }) {
  const { db } = opts;
  const store = opts.contentStore ?? null;
  app.addHook('preHandler', requireRole('admin'));
  const { render, loadClient } = adminKit(db);

  app.get('/admin/c/:cid/atendimento', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const { period, error } = resolvePeriod(req.query, localDate(Date.now(), client.timezone));
    const range = { from: fromLocal(period.de, client.timezone), to: fromLocal(addDays(period.ate, 1), client.timezone) };
    const report = await attendanceReport(db, client, range);
    const msg = error ? flash('erro', 'A data inicial vem depois da final. Mostrando os últimos 30 dias.') : '';
    return render(req, reply, client, 'atendimento', 'Atendimento', attendancePage(report, client, period, msg));
  });

  app.get('/admin/c/:cid/leituras', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const { period, error } = resolvePeriod(req.query, localDate(Date.now(), client.timezone));
    const range = { from: fromLocal(period.de, client.timezone), to: fromLocal(addDays(period.ate, 1), client.timezone) };
    const report = await readingReport(db, client, range);
    const msg = error ? flash('erro', 'A data inicial vem depois da final. Mostrando os últimos 30 dias.') : '';
    return render(req, reply, client, 'leituras', 'Leituras', readingsPage(report, client, period, msg));
  });

  app.get('/admin/c/:cid/conversas', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const q = req.query;
    const pick = <T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined => (allowed.includes(value as T) ? (value as T) : undefined);
    const de = isIsoDate(q.de) ? q.de : '';
    const ate = isIsoDate(q.ate) ? q.ate : '';
    const n = Math.min(50, Math.max(1, Math.floor(Number(q.n)) || 5));
    const filters: ConversationFilters = {
      from: de ? fromLocal(de, client.timezone) : undefined,
      to: ate ? fromLocal(addDays(ate, 1), client.timezone) : undefined,
      origem: pick(q.origem, ORIGENS),
      resultado: pick(q.resultado, ['aberto', 'vendeu', 'nao_comprou'] as const),
      situacao: pick<Situation>(q.situacao, SITUATIONS),
      ficha: pick(q.ficha, ['sem', 'com'] as const),
      q: (q.q ?? '').slice(0, 80),
    };
    const form: ListForm = { de, ate, origem: filters.origem ?? '', resultado: filters.resultado ?? '', situacao: filters.situacao ?? '', ficha: filters.ficha ?? '', q: filters.q ?? '', n };
    const drawn = q.acao === 'sortear';
    const pageNo = Math.floor(Number(q.pagina)) || 1;
    const result = drawn
      ? await drawConversations(db, client, filters, n).then((rows) => ({ rows, total: rows.length, pages: 1, page: 1 }))
      : await listConversations(db, client, filters, pageNo).then((r) => ({ ...r, page: Math.min(Math.max(1, pageNo), r.pages) }));
    const ok = req.query.ok && CONVERSATION_MESSAGES[req.query.ok];
    return render(req, reply, client, 'conversas', 'Conversas', conversationsPage({ client, form, ...result, drawn, msg: flash('ok', ok) }));
  });

  app.get('/admin/c/:cid/conversas/:id', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const detail = await conversationDetail(db, store, client, Number(req.params.id), Math.floor(Number(req.query.pagina)) || 1);
    if (!detail) return reply.code(404).type('text/html').send(notFoundPage(req));
    const ok = req.query.ok && CONVERSATION_MESSAGES[req.query.ok];
    return render(req, reply, client, 'conversas', 'Conversa', conversationPage({ client, detail, ficha: await readingFormData(client, detail.id), msg: flash('ok', ok) }));
  });

  async function readingFormData(client: Client, conversationId: number, note?: NoteView | null) {
    return {
      note: note === undefined ? await loadNote(db, conversationId) : note,
      motivos: await listOptions(db, 'motivo', { includeHidden: true }),
      objecoes: await listOptions(db, 'objecao', { includeHidden: true }),
      criterios: await listOptions(db, 'criterio', { includeHidden: true }),
      hasSale: await conversationHasSale(db, client, conversationId),
    };
  }

  /** What the form posted, as a note input; unknown values are dropped by the service, not trusted here. */
  function noteFromBody(body: Record<string, string | string[] | undefined>): NoteInput {
    const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
    const criteria: Record<number, Rating> = {};
    for (const [key, value] of Object.entries(body)) {
      const m = /^crit_(\d+)$/.exec(key);
      if (m && typeof value === 'string' && value) criteria[Number(m[1])] = value as Rating;
    }
    const lead = typeof body.lead === 'string' && body.lead ? (body.lead as LeadQuality) : null;
    const reason = typeof body.motivo === 'string' && body.motivo ? Number(body.motivo) : null;
    return {
      leadQuality: lead,
      lossReasonId: reason,
      objectionIds: list(body.objecao).map(Number).filter(Number.isInteger),
      criteria,
      goodExample: Boolean(body.bom),
      needsTraining: Boolean(body.treino),
      observation: typeof body.obs === 'string' ? body.obs : '',
    };
  }

  app.post('/admin/c/:cid/conversas/:id/ficha', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const id = Number(req.params.id);
    const detail = await conversationDetail(db, store, client, id);
    if (!detail) return reply.code(404).type('text/html').send(notFoundPage(req));
    const input = noteFromBody((req.body ?? {}) as Record<string, string | string[] | undefined>);
    const result = await saveNote(db, client, id, input);
    if (!result.ok) {
      // The refused values come back in the form so nothing typed is lost.
      const shown: NoteView = {
        leadQuality: input.leadQuality && (LEAD_QUALITIES as readonly string[]).includes(input.leadQuality) ? input.leadQuality : null,
        lossReasonId: input.lossReasonId ?? null,
        objectionIds: input.objectionIds ?? [],
        criteria: Object.fromEntries(Object.entries(input.criteria ?? {}).filter(([, r]) => (RATINGS as readonly string[]).includes(r))),
        goodExample: Boolean(input.goodExample),
        needsTraining: Boolean(input.needsTraining),
        observation: input.observation ?? '',
        updatedAt: Date.now(),
        score: scoreNote(Object.values(input.criteria ?? {})),
      };
      reply.code(400);
      return render(req, reply, client, 'conversas', 'Conversa', conversationPage({ client, detail, ficha: await readingFormData(client, id, shown), msg: flash('erro', result.error) }));
    }
    return reply.redirect(`/admin/c/${client.id}/conversas/${id}?ok=fichaSalva#ficha`, 303);
  });

  // Both actions are final: the confirmation is in the button, and a repeated request is just "already done".
  for (const action of ['limpar', 'ignorar'] as const) {
    app.post(`/admin/c/:cid/conversas/:id/${action}`, async (req: Req, reply) => {
      const client = await loadClient(req, reply);
      if (!client) return;
      const conv = await db.query.conversations.findFirst({
        where: and(eq(conversationsTable.id, Number(req.params.id)), eq(conversationsTable.clientId, client.id)),
      });
      if (!conv) return reply.code(404).type('text/html').send(notFoundPage(req));
      if (action === 'limpar') {
        await clearConversation({ db, store }, client.id, conv.phone);
        return reply.redirect(`/admin/c/${client.id}/conversas/${conv.id}?ok=limpa`, 303);
      }
      await ignoreContact({ db, store }, client.id, conv.phone);
      return reply.redirect(`/admin/c/${client.id}/conversas?ok=ignorada`, 303);
    });
  }

  // The decrypted audio goes straight to the response: no file on disk and nothing for the browser to keep.
  app.get('/admin/c/:cid/conversas/:id/audio/:msgId', async (req: FastifyRequest<{ Params: { cid: string; id: string; msgId: string }; Headers: { range?: string } }>, reply) => {
    const client = await loadClient(req as unknown as Req, reply);
    if (!client) return;
    const audio = await conversationAudio(db, store, client, Number(req.params.id), Number(req.params.msgId));
    if (audio === null) return reply.code(404).send('Áudio não encontrado');
    if (audio === 'ilegivel') return reply.code(422).send('Conteúdo ilegível');
    const { bytes, mime } = audio;
    reply.header('Cache-Control', 'no-store').header('Content-Type', mime).header('Accept-Ranges', 'bytes').header('Content-Disposition', 'inline');
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
      if (start > end || start >= bytes.length) return reply.code(416).header('Content-Range', `bytes */${bytes.length}`).send();
      return reply.code(206).header('Content-Range', `bytes ${start}-${end}/${bytes.length}`).send(bytes.subarray(start, end + 1));
    }
    return reply.send(bytes);
  });

  async function optionsScreen(req: Req, reply: FastifyReply, client: Client, error?: string) {
    const options = Object.fromEntries(await Promise.all(OPTION_KINDS.map(async (k) => [k, await listOptions(db, k, { includeHidden: true })]))) as Record<OptionKind, Awaited<ReturnType<typeof listOptions>>>;
    const ok = req.query.ok && CONVERSATION_MESSAGES[req.query.ok];
    const msg = error ? flash('erro', error) : flash('ok', ok);
    if (error) reply.code(400);
    return render(req, reply, client, 'conversas', 'Opções da ficha', readingOptionsPage({ client, options, usage: await usageByOption(db), msg }));
  }

  app.get('/admin/c/:cid/leituras/opcoes', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    return optionsScreen(req, reply, client);
  });

  app.post('/admin/c/:cid/leituras/opcoes/novo', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const kind = OPTION_KINDS.find((k) => k === req.body?.kind);
    const r = kind ? await addOption(db, kind, req.body?.name ?? '') : ({ ok: false, error: 'Lista inválida.' } as const);
    if (!r.ok) return optionsScreen(req, reply, client, r.error);
    return reply.redirect(`/admin/c/${client.id}/leituras/opcoes?ok=opcaoAdicionada`, 303);
  });

  app.post('/admin/c/:cid/leituras/opcoes/:id/renomear', async (req: Req, reply) => {
    const client = await loadClient(req, reply);
    if (!client) return;
    const r = await renameOption(db, Number(req.params.id), req.body?.name ?? '');
    if (!r.ok) return optionsScreen(req, reply, client, r.error);
    return reply.redirect(`/admin/c/${client.id}/leituras/opcoes?ok=opcaoRenomeada`, 303);
  });

  for (const hide of [true, false]) {
    app.post(`/admin/c/:cid/leituras/opcoes/:id/${hide ? 'ocultar' : 'mostrar'}`, async (req: Req, reply) => {
      const client = await loadClient(req, reply);
      if (!client) return;
      const r = await hideOption(db, Number(req.params.id), hide);
      if (!r.ok) return optionsScreen(req, reply, client, r.error);
      return reply.redirect(`/admin/c/${client.id}/leituras/opcoes?ok=${hide ? 'opcaoOculta' : 'opcaoMostrada'}`, 303);
    });
  }
}

function notFoundPage(req: Req): string {
  return page({ title: 'Não encontrado', user: req.user, body: html`<h1>Conversa não encontrada</h1><p><a href="/admin">Voltar</a></p>` });
}
