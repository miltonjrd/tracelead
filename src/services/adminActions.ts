// The checks and writes of the daily admin screens, with the sentences the admin reads, for both servers.
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { users, type Client } from '../db/schema.js';
import { parseMoney } from '../lib/format.js';
import { addDays, fromLocal, isIsoDate } from '../lib/time.js';
import { createClient, createUser, generatePassword } from './accounts.js';
import { PanelError } from './panel.js';
import { updateSale } from './sales.js';

export const ADMIN_MESSAGES = {
  origem: 'Origem atualizada.',
  venda: 'Venda atualizada.',
  excluida: 'Venda excluída.',
  ignorado: 'Contato ignorado: a conversa foi apagada e o número não será mais registrado.',
} as const;

/** The tag the store pastes in its site. */
export const siteSnippet = (baseUrl: string, publicKey: string) => `<script src="${baseUrl}/t.js" data-client="${publicKey}" async></script>`;

/** The "Novo cliente" fields as the screen shows them again after a refusal. */
export interface NewStoreForm {
  name?: string;
  timezone?: string;
  adsCustomerId?: string;
  whatsappMode?: string;
  username?: string;
}

export type CreateStoreResult =
  | { ok: false; erro: string; values: NewStoreForm }
  /** `login.password` exists only in this answer: only its hash is stored. */
  | { ok: true; client: Client; login: { username: string; password: string } | null };

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : undefined);

/** "Criar cliente": a refusal creates nothing. */
export async function createStore(db: Db, input: Record<string, unknown>): Promise<CreateStoreResult> {
  const values: NewStoreForm = {
    name: text(input.name),
    timezone: text(input.timezone),
    adsCustomerId: text(input.adsCustomerId),
    whatsappMode: typeof input.whatsappMode === 'string' ? input.whatsappMode : undefined,
    username: text(input.username)?.toLowerCase(),
  };
  const fail = (erro: string) => ({ ok: false as const, erro, values });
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
  if (!values.username) return { ok: true, client, login: null };
  const password = generatePassword();
  await createUser(db, { username: values.username, password, role: 'client', clientId: client.id, mustChangePassword: true });
  return { ok: true, client, login: { username: values.username, password } };
}

/** "Salvar" on a sale, from the texts of its fields. Throws PanelError with the sentence to show, and then writes nothing. */
export async function saveSale(db: Db, client: Client, saleId: number, input: Record<string, unknown>): Promise<void> {
  const { valor, data, hora, telefone } = input;
  const cents = parseMoney(valor);
  if (cents === null) throw new PanelError('Valor inválido.');
  // `fromLocal` would roll an impossible day or hour over into the next one: a real day reads back as itself.
  if (!isIsoDate(data) || addDays(data, 0) !== data || typeof hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new PanelError('Data ou hora inválida.');
  await updateSale(db, client, saleId, {
    valorCentavos: cents,
    soldAt: fromLocal(data, client.timezone, hora),
    phone: typeof telefone === 'string' ? telefone : '',
  });
}
