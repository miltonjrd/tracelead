import { setClientActive } from '../../../../../src/services/accounts.js';
import { ADMIN_MESSAGES, createStore, saveSale, siteSnippet } from '../../../../../src/services/adminActions.js';
import { contactsView, findStore, reportView, salesView, storesView, waitingView } from '../../../../../src/services/adminView.js';
import { isOrigem, PanelError, setOrigem } from '../../../../../src/services/panel.js';
import { deleteSale } from '../../../../../src/services/sales.js';
import type { Client } from '../../../../../src/db/schema.js';
import { connected } from '../../../../lib/admin.js';
import { attendanceData, conversationAction, conversationAnswer, conversationsData, optionAction, optionsData, readingsData } from '../../../../lib/adminAnalysis.js';
import { exportAction, exportsData, importedAction, systemAction, systemData, WORKER_FAILED } from '../../../../lib/adminSystem.js';
import { adminFromRequest, guardWrite, json } from '../../../../lib/api.js';
import { headerState } from '../../../../lib/connection.js';
import { config, db } from '../../../../lib/db.js';
import { ignoreStoreContact, pauseStore, resumeStore } from '../../../../lib/worker.js';

type Ctx = { params: Promise<{ rota: string[] }> };

const isId = (s: string | undefined): s is string => s !== undefined && /^[1-9]\d{0,14}$/.test(s);
const unknown = () => json({ erro: 'Ação desconhecida.' }, 404);
/** An address of a store that does not exist answers with the list of the ones that do. */
const noStore = async () => json({ erro: 'Loja não encontrada.', ...(await storesView(db())) }, 404);

async function read(path: string[], query: URLSearchParams): Promise<Response> {
  const [first, id, screen, ...rest] = path;
  if (first === 'sem-resposta' && id === undefined) return json(await waitingView(db(), connected));
  if (first !== 'lojas') return unknown();
  if (id === undefined) return json(await storesView(db()));
  const answer = screen === undefined ? undefined : screenAnswer(screen, rest, query);
  if (!answer) return unknown();
  const client = isId(id) ? await findStore(db(), id) : undefined;
  return client ? answer(client) : noStore();
}

/** The reading an address of one store names, as the segments after its id. */
function screenAnswer(screen: string, rest: string[], query: URLSearchParams): ((client: Client) => Promise<Response>) | undefined {
  const path = [screen, ...rest].join('/');
  const conversation = /^conversas\/([^/]+)$/.exec(path);
  if (conversation) return (c) => conversationAnswer(c, conversation[1]!, query);
  const screens: Record<string, (client: Client) => Promise<unknown>> = {
    relatorio: (c) => reportView(db(), c, query.get('semana')),
    contatos: (c) => contactsView(db(), c, query.get('filtro')),
    vendas: (c) => salesView(db(), c),
    exportacoes: exportsData,
    sistema: systemData,
    'sem-resposta': (c) => waitingView(db(), connected, undefined, c.id),
    whatsapp: (c) => headerState(db(), c, config().internalApi),
    atendimento: (c) => attendanceData(c, query),
    leituras: (c) => readingsData(c, query),
    'leituras/opcoes': optionsData,
    conversas: (c) => conversationsData(c, query),
  };
  return Object.hasOwn(screens, path) ? async (c) => json(await screens[path]!(c)) : undefined;
}

async function newStore(body: Record<string, unknown>): Promise<Response> {
  const result = await createStore(db(), body);
  if (!result.ok) return json({ erro: result.erro }, 422);
  const { client, login } = result;
  return json({ loja: { id: client.id, nome: client.name }, snippet: siteSnippet(config().baseUrl, client.publicKey), login });
}

/** The change is stored first: if the worker then fails, the answer carries the list as it was stored. */
async function setActive(client: Client, active: boolean): Promise<Response> {
  await setClientActive(db(), client.id, active);
  const target = config().internalApi;
  // Only a QR code store has a session to reopen; closing one is asked for any store.
  const told = !active ? await pauseStore(target, client.id) : client.whatsappMode === 'baileys' ? await resumeStore(target, client.id) : 'ok';
  const list = await storesView(db());
  return told === 'ok' ? json(list) : json({ erro: WORKER_FAILED, ...list }, 502);
}

async function contactAction(client: Client, contactId: number, action: string, body: Record<string, unknown>): Promise<Response> {
  if (action === 'origem') {
    if (!isOrigem(body.origem)) return json({ erro: 'Origem inválida' }, 422);
    try {
      await setOrigem(db(), client.id, contactId, body.origem, { overrideTracked: true });
    } catch (err) {
      if (!(err instanceof PanelError)) throw err;
      return json({ erro: err.message }, 422);
    }
    return json({ mensagem: ADMIN_MESSAGES.origem });
  }
  // The conversation archive is open only in the worker, so it is the one that erases.
  const told = await ignoreStoreContact(config().internalApi, client.id, contactId);
  if (told === 'ok') return json({ mensagem: ADMIN_MESSAGES.ignorado });
  return told === 'notfound' ? json({ erro: 'Contato não encontrado' }, 404) : json({ erro: WORKER_FAILED }, 502);
}

/** Every answer about a sale, refused or not, carries the list as it is now. */
async function saleAction(client: Client, saleId: number, remove: boolean, body: Record<string, unknown>): Promise<Response> {
  try {
    if (remove) await deleteSale(db(), client.id, saleId);
    else await saveSale(db(), client, saleId, body);
  } catch (err) {
    if (!(err instanceof PanelError)) throw err;
    return json({ erro: err.message, ...(await salesView(db(), client)) }, 422);
  }
  return json({ mensagem: remove ? ADMIN_MESSAGES.excluida : ADMIN_MESSAGES.venda, ...(await salesView(db(), client)) });
}

async function write(path: string[], body: Record<string, unknown>, username: string): Promise<Response> {
  const [first, id, verb, item, last, ...rest] = path;
  // The longest address is the one of an option: `leituras/opcoes/:id/renomear`.
  const option = verb === 'leituras' && item === 'opcoes';
  if (first !== 'lojas' || (rest.length && !option)) return unknown();
  if (id === undefined) return newStore(body);
  let run: ((client: Client) => Promise<Response>) | undefined;
  if (option) run = optionAction(path.slice(4), body);
  else if (verb === 'conversas' && item !== undefined && last !== undefined) run = conversationAction(item, last, body);
  else if ((verb === 'ativar' || verb === 'desativar') && item === undefined) run = (c) => setActive(c, verb === 'ativar');
  else if (verb === 'contatos' && isId(item) && (last === 'origem' || last === 'ignorar')) run = (c) => contactAction(c, Number(item), last, body);
  else if (verb === 'vendas' && isId(item) && (last === undefined || last === 'excluir')) run = (c) => saleAction(c, Number(item), last === 'excluir', body);
  else if (verb === 'exportacoes' && item === undefined) run = (c) => exportAction(c, body.tipo);
  else if (verb === 'exportacoes' && last === 'importado') run = (c) => importedAction(c, item!);
  else if (verb === 'sistema' && item !== undefined) run = systemAction(last === undefined ? item : `${item}/${last}`, body, username);
  if (!run) return unknown();
  const client = isId(id) ? await findStore(db(), id) : undefined;
  return client ? run(client) : noStore();
}

/** Only the address, which holds ids: the error itself may carry a name, a phone or a value. */
async function guarded(req: Request, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch {
    console.error(`Falha na API do admin: ${req.method} ${new URL(req.url).pathname}`);
    return json({ erro: 'Não foi possível concluir. Tente de novo.' }, 500);
  }
}

export async function GET(req: Request, { params }: Ctx) {
  const admin = await adminFromRequest(req);
  if (admin instanceof Response) return admin;
  const { rota } = await params;
  return guarded(req, () => read(rota, new URL(req.url).searchParams));
}

export async function POST(req: Request, { params }: Ctx) {
  const admin = await adminFromRequest(req);
  if (admin instanceof Response) return admin;
  const refused = guardWrite(req);
  if (refused) return refused;
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ erro: 'Pedido recusado.' }, 403);
  const { rota } = await params;
  return guarded(req, () => write(rota, body as Record<string, unknown>, admin.username));
}
