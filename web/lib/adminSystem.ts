// "Exportações" and "Sistema": the same readings for the first paint and the api, and what the buttons do.
import { exportsView, generateExport, markImported, saveGoogleAdsForm, SYSTEM_MESSAGES, systemView, formFields, type SystemConnection, type SystemDto } from '../../src/services/adminSystemView.js';
import { findStore } from '../../src/services/adminView.js';
import type { Client } from '../../src/db/schema.js';
import { json } from './api.js';
import { config, db } from './db.js';
import { askWorker, backupStore, saveStoreAnalysis, syncStoreSpend, systemState } from './worker.js';

export const WORKER_FAILED = 'Não foi possível falar com o WhatsApp.';
const failed = () => json({ erro: WORKER_FAILED }, 502);

export const exportsData = (client: Client) => exportsView(db(), config(), client);

/** With no answer from the worker the screen still opens, with WhatsApp shown as disconnected. */
export async function systemData(client: Client): Promise<SystemDto> {
  const connection: SystemConnection = (await systemState(config().internalApi, client.id)) ?? {
    status: { state: 'desconectado' },
    health: [],
    keyConfigured: config().conversation.key !== null,
  };
  return systemView(db(), config(), client, connection);
}

/** The screen as it is after a write, with the store read again. */
const systemAfter = async (client: Client) => systemData((await findStore(db(), client.id))!);

export async function exportAction(client: Client, tipo: unknown): Promise<Response> {
  const done = generateExport(db(), client, tipo);
  return done ? json({ mensagem: done.mensagem, ...(await exportsData(client)) }) : json({ erro: 'Tipo inválido' }, 422);
}

export async function importedAction(client: Client, arquivo: string): Promise<Response> {
  const mensagem = await markImported(db(), client, arquivo);
  return json({ mensagem, ...(await exportsData(client)) });
}

async function analysis(client: Client, body: Record<string, unknown>, username: string): Promise<Response> {
  const reply = await saveStoreAnalysis(config().internalApi, client.id, formFields(body), username);
  if (reply.kind !== 'ok') return failed();
  const { resultado } = reply.body;
  if (!resultado.ok) return json({ erro: resultado.erro }, 422);
  return json({ mensagem: resultado.mensagem, ...(await systemAfter(client)) });
}

async function googleAds(client: Client, body: Record<string, unknown>): Promise<Response> {
  const { mensagem } = await saveGoogleAdsForm(db(), client, formFields(body));
  return json({ mensagem, ...(await systemAfter(client)) });
}

async function disconnect(client: Client): Promise<Response> {
  const reply = await askWorker(config().internalApi, client.id, 'desconectar');
  if (reply.kind !== 'ok') return failed();
  return json({ mensagem: SYSTEM_MESSAGES.whatsappDesconectado, ...(await systemAfter(client)) });
}

/** A job that ran and failed is a 200 with `erro` and the table that details it. */
async function job(client: Client, run: typeof backupStore): Promise<Response> {
  const reply = await run(config().internalApi, client.id);
  if (reply.kind !== 'ok') return failed();
  const said = reply.body.concluido ? { mensagem: SYSTEM_MESSAGES.job } : { erro: SYSTEM_MESSAGES.jobErro };
  return json({ ...said, ...(await systemAfter(client)) });
}

/** The button of "Sistema" an address names, as the segments after `sistema/`; undefined when there is none. */
export function systemAction(path: string, body: Record<string, unknown>, username: string): ((client: Client) => Promise<Response>) | undefined {
  if (path === 'conversas') return (c) => analysis(c, body, username);
  if (path === 'google-ads') return (c) => googleAds(c, body);
  if (path === 'whatsapp/desconectar') return disconnect;
  if (path === 'backup') return (c) => job(c, backupStore);
  if (path === 'gasto') return (c) => job(c, syncStoreSpend);
  return undefined;
}
