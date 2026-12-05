import type { Client } from '../../../../../../src/db/schema.js';
import { createStage, createTemplateStages, deleteStage, FUNNEL_MESSAGE, listStageDtos, moveStage, renameStage } from '../../../../../../src/services/funnel.js';
import { PanelError } from '../../../../../../src/services/panel.js';
import { guardWrite, json, storeFromRequest } from '../../../../../lib/api.js';
import { db } from '../../../../../lib/db.js';

type Ctx = { params: Promise<{ acao?: string[] }> };
/** Runs one write; the answer is the message for the store, when there is one. */
type Action = (client: Client, id: number, body: Record<string, unknown>) => Promise<string | void>;

const create: Action = async (client, _, body) => FUNNEL_MESSAGE.created((await createStage(db(), client.id, body.nome)).name);

const template: Action = async (client) => {
  await createTemplateStages(db(), client.id);
  return FUNNEL_MESSAGE.template;
};

const ON_STAGE = new Map<string, Action>([
  ['renomear', async (client, id, body) => {
    await renameStage(db(), client.id, id, body.nome);
    return FUNNEL_MESSAGE.renamed;
  }],
  ['subir', (client, id) => moveStage(db(), client.id, id, 'up')],
  ['descer', (client, id) => moveStage(db(), client.id, id, 'down')],
  ['excluir', async (client, id) => FUNNEL_MESSAGE.deleted(await deleteStage(db(), client.id, id))],
]);

/** `/funil`, `/funil/modelo` and `/funil/:id/<verb>`; anything else is no action. */
function actionOf(path: string[]): { run: Action; id: number } | null {
  const [first, verb, ...rest] = path;
  if (first === undefined) return { run: create, id: 0 };
  if (first === 'modelo' && verb === undefined) return { run: template, id: 0 };
  const run = verb !== undefined && !rest.length && /^\d+$/.test(first) ? ON_STAGE.get(verb) : undefined;
  return run ? { run, id: Number(first) } : null;
}

export async function GET(req: Request, { params }: Ctx) {
  const client = await storeFromRequest(req);
  if (client instanceof Response) return client;
  if ((await params).acao) return json({ erro: 'Ação desconhecida.' }, 404);
  return json({ etapas: await listStageDtos(db(), client.id) });
}

/** One write on the funnel; the store comes from the session, and every answer carries the list as it is now. */
export async function POST(req: Request, { params }: Ctx) {
  const client = await storeFromRequest(req);
  if (client instanceof Response) return client;
  const refused = guardWrite(req);
  if (refused) return refused;
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ erro: 'Pedido recusado.' }, 403);
  const action = actionOf((await params).acao ?? []);
  if (!action) return json({ erro: 'Ação desconhecida.' }, 404);
  try {
    const mensagem = (await action.run(client, action.id, body as Record<string, unknown>)) || undefined;
    return json({ etapas: await listStageDtos(db(), client.id), mensagem });
  } catch (err) {
    if (err instanceof PanelError) return json({ erro: err.message, etapas: await listStageDtos(db(), client.id) }, 422);
    // Only the ids: the error itself may carry the name the store typed.
    console.error(`Falha na ação do funil: loja ${client.id}, etapa ${action.id || '-'}`);
    return json({ erro: 'Não foi possível salvar. Tente de novo.' }, 500);
  }
}
