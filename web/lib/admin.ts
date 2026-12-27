// The readings of the admin screens, by the same services for the first paint and for the api.
import { contactsView, findStore, reportView, salesView, waitingView } from '../../src/services/adminView.js';
import type { Client } from '../../src/db/schema.js';
import type { Route } from '../app/admin/routes.js';
import { attendanceData, conversationAnswer, conversationsData, optionsData, readingsData } from './adminAnalysis.js';
import { exportsData, systemData } from './adminSystem.js';
import { config, db } from './db.js';
import { askWorker } from './worker.js';

/** Whether the store's WhatsApp is connected, as the worker answers; no answer counts as not. */
export async function connected(client: Client): Promise<boolean> {
  const reply = await askWorker(config().internalApi, client.id);
  return reply.kind === 'ok' && reply.status.state === 'conectado';
}

/** Null while the worker, which alone opens the chat text, does not answer: the screen asks again. */
async function conversation(client: Client, route: Extract<Route, { tela: 'conversa' }>): Promise<unknown> {
  const reply = await conversationAnswer(client, route.conversa, new URLSearchParams(route.pagina === null ? {} : { pagina: route.pagina }));
  if (reply.status === 404) return undefined;
  return reply.ok ? reply.json() : null;
}

/** Undefined when the address names a store or a conversation that does not exist. */
export async function readScreen(route: Route): Promise<unknown> {
  if (route.tela === 'novo') return null;
  if (route.tela === 'espera' && route.id === undefined) return waitingView(db(), connected);
  const client = await findStore(db(), route.id!);
  if (!client) return undefined;
  if (route.tela === 'espera') return waitingView(db(), connected, undefined, client.id);
  if (route.tela === 'contatos') return contactsView(db(), client, route.filtro);
  if (route.tela === 'vendas') return salesView(db(), client);
  if (route.tela === 'exportacoes') return exportsData(client);
  if (route.tela === 'sistema') return systemData(client);
  if (route.tela === 'atendimento') return attendanceData(client, new URLSearchParams(route.query));
  if (route.tela === 'leituras') return readingsData(client, new URLSearchParams(route.query));
  if (route.tela === 'opcoes') return optionsData(client);
  if (route.tela === 'conversas') return conversationsData(client, new URLSearchParams(route.query));
  if (route.tela === 'conversa') return conversation(client, route);
  return reportView(db(), client, route.semana);
}
