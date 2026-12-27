// What the daily admin screens show, with texts, dates and money already written in each store's time
// zone and currency, so the browser repeats no rule of the app.
import { and, desc, eq, gte } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { clicks, clients, contacts, ORIGENS, type Client, type Contact, type Origem } from '../db/schema.js';
import { centsToInput, formatMoney, formatPhone } from '../lib/format.js';
import { addDays, DAY_MS, formatDateBr, isIsoDate, localDate, localDateTime, weekStart } from '../lib/time.js';
import { noAlertReason } from './alertFeed.js';
import { formatSpan } from '../views/conversations.js';
import { ORIGEM_LABEL, STATUS_LABEL } from '../views/labels.js';
import { lastSpendDate, weeklyReport } from './report.js';
import { listSales } from './sales.js';
import { countLeads, hasAlert, overdueByStore } from './waits.js';

const SIXTY_DAYS = 60 * DAY_MS;

// ---- formats, shared with the screens Fastify still serves ----

export function dateTime(ts: number, client: Client): string {
  const [d, t] = localDateTime(ts, client.timezone).split(' ');
  return `${formatDateBr(d!)} ${t!.slice(0, 5)}`;
}

export function money(micros: number, client: Client): string {
  return formatMoney(Math.round(micros / 10_000), client.currency);
}

export function ratio(value: number, cost: number): string {
  return cost > 0 ? `${(value / cost).toFixed(1).replace('.', ',')}×` : '—';
}

export function pct(n: number, d: number): string {
  return d > 0 ? `${Math.round((n / d) * 100)}%` : '—';
}

// ---- stores ----

/** Every store, in the order the admin reads them. */
export function listStores(db: Db): Promise<Client[]> {
  return db.select().from(clients).orderBy(clients.name);
}

/** The store an address names, by its id as text; undefined when there is none. */
export async function findStore(db: Db, id: string | number): Promise<Client | undefined> {
  // Only the id as it is written: "01", "1.0" or "1e0" name no store, for the page as for the api.
  return /^[1-9]\d{0,14}$/.test(String(id)) ? db.query.clients.findFirst({ where: eq(clients.id, Number(id)) }) : undefined;
}

export interface StoresDto {
  lojas: { id: number; nome: string; ativa: boolean }[];
  /** The only store there is: `/admin` without `todos` opens its report. Null otherwise. */
  unica: number | null;
}

export async function storesView(db: Db): Promise<StoresDto> {
  const list = await listStores(db);
  return {
    lojas: list.map((c) => ({ id: c.id, nome: c.name, ativa: c.active })),
    unica: list.length === 1 ? list[0]!.id : null,
  };
}

/** What every screen of one store says about it. */
export interface LojaDto {
  id: number;
  nome: string;
}

const lojaDto = (c: Client): LojaDto => ({ id: c.id, nome: c.name });

// ---- weekly report ----

/** The Monday of the week an address asks for: never past the current one, which is also the default. */
export function reportWeek(client: Client, semana: unknown, now = Date.now()): { start: string; atual: boolean } {
  const current = weekStart(localDate(now, client.timezone));
  const asked = isIsoDate(semana) ? weekStart(semana) : current;
  const start = asked > current ? current : asked;
  return { start, atual: start === current };
}

export interface ReportDto {
  loja: LojaDto;
  /** The Monday on screen, as the `semana` of the address. */
  semana: string;
  titulo: string;
  /** The `semana` of "← Anterior". */
  anterior: string;
  /** The `semana` of "Próxima →"; null on the current week, which has no such button. */
  proxima: string | null;
  gastoSincronizado: string;
  blocos: { rotulo: string; valor: string }[];
  campanhas: { chave: string; nome: string; gasto: string; cliques: number; conversas: number; vendas: number; valor: string; retorno: string }[];
  origens: { origem: Origem; nome: string; conversas: number; vendas: number; valor: string }[];
  saude: { rotulo: string; valor: string }[];
}

export async function reportView(db: Db, client: Client, semana?: string | null, now = Date.now()): Promise<ReportDto> {
  const { start, atual } = reportWeek(client, semana, now);
  const r = await weeklyReport(db, client, start, now);
  const lastSpend = await lastSpendDate(db, client.id);
  const { totals } = r;
  return {
    loja: lojaDto(client),
    semana: r.start,
    titulo: `Semana de ${formatDateBr(r.start)} a ${formatDateBr(r.end)}`,
    anterior: addDays(r.start, -7),
    proxima: atual ? null : addDays(r.start, 7),
    gastoSincronizado: lastSpend
      ? `Gasto sincronizado até ${formatDateBr(lastSpend)}.`
      : 'Gasto ainda não sincronizado com o Google Ads (veja Sistema).',
    blocos: [
      { rotulo: 'Gasto', valor: money(totals.costMicros, client) },
      { rotulo: 'Conversas', valor: String(totals.conversas) },
      { rotulo: 'Vendas', valor: String(totals.vendas) },
      { rotulo: 'Valor vendido', valor: formatMoney(totals.valorCentavos, client.currency) },
      { rotulo: 'Retorno dos anúncios', valor: ratio(totals.valorAnuncioCentavos * 10_000, totals.costMicros) },
      { rotulo: 'Custo por conversa', valor: totals.conversas && totals.costMicros ? money(totals.costMicros / totals.conversas, client) : '—' },
    ],
    campanhas: r.campaigns.map((c) => ({
      chave: c.key,
      nome: c.name,
      gasto: money(c.costMicros, client),
      cliques: c.adClicks,
      conversas: c.conversas,
      vendas: c.vendas,
      valor: formatMoney(c.valorCentavos, client.currency),
      retorno: ratio(c.valorCentavos * 10_000, c.costMicros),
    })),
    origens: r.origens.map((o) => ({
      origem: o.origem,
      nome: ORIGEM_LABEL[o.origem],
      conversas: o.conversas,
      vendas: o.vendas,
      valor: formatMoney(o.valorCentavos, client.currency),
    })),
    saude: [
      { rotulo: 'Cliques no botão do WhatsApp', valor: String(r.botaoCliques) },
      { rotulo: 'Conversas ligadas a um clique', valor: `${r.conversasRastreadas} (${pct(r.conversasRastreadas, totals.conversas)} das conversas)` },
      { rotulo: 'Cliques que viraram conversa', valor: pct(r.conversasRastreadas, r.botaoCliques) },
      { rotulo: 'Contatos de dias anteriores ainda sem marcação', valor: String(r.pendentesMarcacao) },
    ],
  };
}

// ---- contacts ----

export type ContactsFilter = 'desconhecida' | 'todos';

export const contactsFilter = (raw: unknown): ContactsFilter => (raw === 'todos' ? 'todos' : 'desconhecida');

/** The contacts that arrived in the last 60 days, newest first. */
export function adminContacts(db: Db, clientId: number, filtro: ContactsFilter, now = Date.now()): Promise<{ contact: Contact; gclid: string | null }[]> {
  return db
    .select({ contact: contacts, gclid: clicks.gclid })
    .from(contacts)
    .leftJoin(clicks, eq(clicks.id, contacts.clickId))
    .where(
      and(
        eq(contacts.clientId, clientId),
        gte(contacts.firstMessageAt, now - SIXTY_DAYS),
        filtro === 'desconhecida' ? eq(contacts.origem, 'desconhecida') : undefined,
      ),
    )
    .orderBy(desc(contacts.firstMessageAt));
}

export const trackingLabel = (c: Contact, gclid: string | null) => (c.clickId ? (gclid ? 'clique + gclid' : 'clique sem gclid') : '—');

export interface ContactsDto {
  loja: LojaDto;
  filtro: ContactsFilter;
  linhas: { id: number; nome: string; telefone: string; chegou: string; rastreio: string; status: string; origem: Origem }[];
  /** The options of every "Origem" select. */
  origens: { valor: Origem; rotulo: string }[];
  /** What the screen says when `linhas` is empty. */
  vazio: string;
}

export async function contactsView(db: Db, client: Client, filtro: unknown, now = Date.now()): Promise<ContactsDto> {
  const chosen = contactsFilter(filtro);
  const rows = await adminContacts(db, client.id, chosen, now);
  return {
    loja: lojaDto(client),
    filtro: chosen,
    linhas: rows.map(({ contact: c, gclid }) => ({
      id: c.id,
      nome: c.name ?? '',
      telefone: formatPhone(c.phone),
      chegou: dateTime(c.firstMessageAt, client),
      rastreio: trackingLabel(c, gclid),
      status: STATUS_LABEL[c.status],
      origem: c.origem,
    })),
    origens: ORIGENS.map((o) => ({ valor: o, rotulo: ORIGEM_LABEL[o] })),
    vazio: chosen === 'desconhecida' ? 'Nenhum contato sem origem nos últimos 60 dias.' : 'Nenhum contato nos últimos 60 dias.',
  };
}

// ---- sales ----

export interface SalesDto {
  loja: LojaDto;
  /** `valor`, `data`, `hora` and `telefone` are the values of the inputs. */
  vendas: { id: number; titulo: string; enviada: string | null; valor: string; data: string; hora: string; telefone: string }[];
}

export async function salesView(db: Db, client: Client, now = Date.now()): Promise<SalesDto> {
  const rows = await listSales(db, client.id, now - SIXTY_DAYS);
  return {
    loja: lojaDto(client),
    vendas: rows.map(({ sale: s, contact: c }) => {
      const [data, time] = localDateTime(s.soldAt, client.timezone).split(' ');
      return {
        id: s.id,
        titulo: c.name ?? formatPhone(c.phone),
        enviada: s.exportadaEm ? `Enviada ao Ads em ${dateTime(s.exportadaEm, client)}` : null,
        valor: centsToInput(s.valorCentavos),
        data: data!,
        hora: time!.slice(0, 5),
        telefone: c.phone,
      };
    }),
  };
}

// ---- leads without an answer ----

/** The stores, or only the one asked for, and, for the ones with any, their overdue leads. */
export async function waitingStores(db: Db, now = Date.now(), loja?: number) {
  const all = await listStores(db);
  const stores = loja === undefined ? all : all.filter((c) => c.id === loja);
  return { stores, groups: await overdueByStore(db, stores, now) };
}

/** The number beside "Sem resposta" in the admin menu. */
export async function waitingCount(db: Db, now = Date.now(), loja?: number): Promise<number> {
  return countLeads((await waitingStores(db, now, loja)).groups);
}

export interface WaitingDto {
  total: number;
  lojas: { id: number; nome: string; total: number; aviso: string | null; leads: { contactId: number; quem: string; telefone: string; conversationId: number; espera: string }[] }[];
  /** What the screen says when `lojas` is empty. */
  vazio: string;
  /** "Lojas sem alerta": each links to its "Sistema". */
  semAlerta: { id: number; nome: string; motivo: string }[];
}

/** `connected` is asked only about the stores that have someone waiting. */
export async function waitingView(db: Db, connected: (client: Client) => boolean | Promise<boolean>, now = Date.now(), loja?: number): Promise<WaitingDto> {
  const { stores, groups } = await waitingStores(db, now, loja);
  return {
    total: countLeads(groups),
    lojas: await Promise.all(
      groups.map(async ({ client, leads }) => ({
        id: client.id,
        nome: client.name,
        total: leads.length,
        aviso: (await connected(client)) ? null : 'WhatsApp desconectado: a lista pode estar desatualizada.',
        leads: leads.map((l) => ({ contactId: l.contactId, quem: l.name ?? formatPhone(l.phone), telefone: formatPhone(l.phone), conversationId: l.conversationId, espera: `espera há ${formatSpan(now - l.startAt)}` })),
      })),
    ),
    vazio: 'Nenhum lead sem resposta acima do prazo.',
    semAlerta: stores.filter((c) => c.active && !hasAlert(c)).map((c) => ({ id: c.id, nome: c.name, motivo: noAlertReason(c) })),
  };
}
