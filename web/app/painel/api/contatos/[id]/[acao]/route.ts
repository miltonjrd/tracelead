import { parseMoney } from '../../../../../../../src/lib/format.js';
import type { Client } from '../../../../../../../src/db/schema.js';
import { parseStageId, setContactStage } from '../../../../../../../src/services/funnel.js';
import { AlreadySoldError, isOrigem, markNotBought, markSold, PanelError, reopen, setOrigem } from '../../../../../../../src/services/panel.js';
import { actionMessage } from '../../../../../../../src/services/panelView.js';
import { guardWrite, json, sessionFromRequest } from '../../../../../../lib/api.js';
import { db } from '../../../../../../lib/db.js';

type Result = { mensagem?: string; desfazer?: number };
type Action = (client: Client, id: number, body: Record<string, unknown>, userId: number) => Promise<Result>;

const ACTIONS = new Map<string, Action>([
  ['venda', async (client, id, body, userId) => {
    const cents = parseMoney(body.valor);
    if (cents === null) throw new PanelError('Digite o valor da venda, por exemplo 150 ou 1.250,90.');
    await markSold(db(), client.id, id, cents, userId);
    return { mensagem: actionMessage('venda', { centavos: cents, currency: client.currency }), desfazer: id };
  }],
  ['nao-comprou', async (client, id) => {
    await markNotBought(db(), client.id, id);
    return { mensagem: actionMessage('nao-comprou'), desfazer: id };
  }],
  ['reabrir', async (client, id) => {
    await reopen(db(), client.id, id);
    return { mensagem: actionMessage('reabrir') };
  }],
  ['etapa', async (client, id, body) => {
    await setContactStage(db(), client.id, id, parseStageId(body.etapa));
    return {};
  }],
  ['origem', async (client, id, body) => {
    const { origem } = body;
    if (!isOrigem(origem) || origem === 'anuncio') throw new PanelError('Origem inválida');
    await setOrigem(db(), client.id, id, origem, { overrideTracked: false });
    return { mensagem: actionMessage('origem') };
  }],
]);

/** One write about one contact, by the same services as the Fastify screen; the store and the user come from the session. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; acao: string }> }) {
  const session = await sessionFromRequest(req);
  if (session instanceof Response) return session;
  const refused = guardWrite(req);
  if (refused) return refused;
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ erro: 'Pedido recusado.' }, 403);
  const { id, acao } = await params;
  const run = ACTIONS.get(acao);
  if (!run) return json({ erro: 'Ação desconhecida.' }, 404);
  const contactId = Number(id);
  try {
    return json(await run(session.client, contactId, body as Record<string, unknown>, session.userId));
  } catch (err) {
    // Only the sale says so: its window has to close, since asking again can never work.
    if (err instanceof AlreadySoldError && acao === 'venda') return json({ erro: err.message, jaVendido: true }, 422);
    if (err instanceof PanelError) return json({ erro: err.message }, 422);
    // Only the ids: the error itself may carry the name, the phone or the value.
    console.error(`Falha na ação do painel: loja ${session.client.id}, contato ${contactId}`);
    return json({ erro: 'Não foi possível salvar. Tente de novo.' }, 500);
  }
}
