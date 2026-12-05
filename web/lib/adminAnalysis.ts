// "Atendimento", "Leituras", "Opções da ficha", "Conversas" and one conversation: the same readings for the
// first paint and the api, and what the buttons do. The chat text comes from the worker; this app never
// opens the conversation archive, and logs nothing of what goes through here.
import { attendanceView, changeOption, optionsView, readingsView, type OptionAction, type PeriodQuery } from '../../src/services/analysisView.js';
import { conversationsView, findConversation, NOTE_MESSAGES, noteForm, saveNoteForm, type ListQuery } from '../../src/services/conversationScreens.js';
import type { Client } from '../../src/db/schema.js';
import { json } from './api.js';
import { config, db } from './db.js';
import { endStoreConversation, readConversation } from './worker.js';
import { WORKER_FAILED } from './adminSystem.js';

const failed = () => json({ erro: WORKER_FAILED }, 502);
const noConversation = () => json({ erro: 'Conversa não encontrada.' }, 404);

const params = (query: URLSearchParams) => Object.fromEntries(query) as PeriodQuery & ListQuery;

export const attendanceData = (client: Client, query: URLSearchParams) => attendanceView(db(), client, params(query));
export const readingsData = (client: Client, query: URLSearchParams) => readingsView(db(), client, params(query));
export const optionsData = (client: Client) => optionsView(db(), client);
export const conversationsData = (client: Client, query: URLSearchParams) => conversationsView(db(), client, params(query));

/** One conversation. Whether it exists is answered here, so that a worker that is away never hides a 404. */
export async function conversationAnswer(client: Client, id: string, query: URLSearchParams): Promise<Response> {
  const conv = await findConversation(db(), client, id);
  if (!conv) return noConversation();
  const reply = await readConversation(config().internalApi, client.id, conv.id, query.get('pagina'));
  if (reply.kind === 'ok') return json(reply.body);
  return reply.kind === 'notfound' ? noConversation() : failed();
}

/** "Salvar ficha", "Limpar conversa" and "Ignorar contato"; undefined when there is no such button. */
export function conversationAction(id: string, action: string, body: Record<string, unknown>): ((client: Client) => Promise<Response>) | undefined {
  if (action !== 'ficha' && action !== 'limpar' && action !== 'ignorar') return undefined;
  return async (client) => {
    const conv = await findConversation(db(), client, id);
    if (!conv) return noConversation();
    if (action === 'ficha') {
      const saved = await saveNoteForm(db(), client, conv.id, body);
      if (!saved.ok) return json({ erro: saved.erro }, 422);
      return json({ mensagem: saved.mensagem, ficha: await noteForm(db(), client, conv.id) });
    }
    const told = await endStoreConversation(config().internalApi, client.id, conv.id, action);
    if (told === 'notfound') return noConversation();
    return told === 'ok' ? json({ mensagem: NOTE_MESSAGES[action === 'limpar' ? 'limpa' : 'ignorada'] }) : failed();
  };
}

/** A button of "Opções da ficha", as the segments after `leituras/opcoes/`. */
export function optionAction(path: string[], body: Record<string, unknown>): ((client: Client) => Promise<Response>) | undefined {
  const [first, tipo, ...rest] = path;
  let action: OptionAction;
  if (first === 'novo' && tipo === undefined) action = { tipo: 'novo', kind: body.kind, name: body.name };
  else if (/^[1-9]\d{0,14}$/.test(first ?? '') && !rest.length && (tipo === 'renomear' || tipo === 'ocultar' || tipo === 'mostrar')) {
    action = tipo === 'renomear' ? { tipo, id: Number(first), name: body.name } : { tipo, id: Number(first) };
  } else return undefined;
  return async (client) => {
    const done = await changeOption(db(), action);
    return done.ok ? json({ mensagem: done.mensagem, ...(await optionsData(client)) }) : json({ erro: done.erro }, 422);
  };
}
