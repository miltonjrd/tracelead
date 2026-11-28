import { and, asc, count, eq, gte, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { adSpend, clicks, contacts, funnelStages, sales, type Client, type Click, type Contact, type Origem } from '../db/schema.js';
import { addDays, fromLocal, isIsoDate, localDate, weekStart } from '../lib/time.js';

export const MAX_PERIOD_DAYS = 366;
/** Each shortcut: how many days it covers and how many days before today it ends. */
const ATALHOS = { hoje: [1, 0], ontem: [1, 1], '7': [7, 0], '30': [30, 0], '90': [90, 0] } as const;
export type Atalho = keyof typeof ATALHOS;
export type PeriodNotice = 'invertido' | 'limite';

/** Local days "YYYY-MM-DD", both included, as the results screen shows them. */
export interface ResultsPeriod {
  de: string;
  ate: string;
  atalho: Atalho | null;
  notice: PeriodNotice | null;
}

function preset(atalho: Atalho, today: string, notice: PeriodNotice | null = null): ResultsPeriod {
  const [days, ago] = ATALHOS[atalho];
  const ate = addDays(today, -ago);
  return { de: addDays(ate, 1 - days), ate, atalho, notice };
}

function daysBetween(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000) + 1;
}

/** The period asked in the URL: a shortcut, or "de" and "ate"; anything else is the last 7 days. */
export function resolveResultsPeriod(query: Record<string, string | undefined>, today: string): ResultsPeriod {
  const atalho = query.atalho;
  if (atalho && Object.hasOwn(ATALHOS, atalho)) return preset(atalho as Atalho, today);
  const { de, ate } = query;
  if (!isIsoDate(de) || !isIsoDate(ate)) return preset('7', today);
  if (de > ate) return preset('7', today, 'invertido');
  if (daysBetween(de, ate) > MAX_PERIOD_DAYS) return { de: addDays(ate, 1 - MAX_PERIOD_DAYS), ate, atalho: null, notice: 'limite' };
  return { de, ate, atalho: null, notice: null };
}

/** One bar pair of the chart: a day (`de` = `ate`) or a week clipped by the period. */
export interface SeriesPoint {
  de: string;
  ate: string;
  conversas: number;
  vendas: number;
}

export interface ResultsSeries {
  granularity: 'dia' | 'semana';
  points: SeriesPoint[];
}

/** Up to this many days the chart has a pair of bars per day; above it, per week. */
export const DAILY_MAX_DAYS = 31;

function buildSeries(period: ResultsPeriod, contactDays: string[], saleDays: string[]): ResultsSeries {
  const daily = daysBetween(period.de, period.ate) <= DAILY_MAX_DAYS;
  const bucketStart = (day: string) => (daily ? day : weekStart(day));
  const points = new Map<string, SeriesPoint>();
  for (let day = period.de; day <= period.ate; day = addDays(day, 1)) {
    const start = bucketStart(day);
    if (points.has(start)) continue;
    const end = daily ? day : addDays(start, 6);
    points.set(start, {
      de: start < period.de ? period.de : start,
      ate: end > period.ate ? period.ate : end,
      conversas: 0,
      vendas: 0,
    });
  }
  for (const day of contactDays) points.get(bucketStart(day))!.conversas++;
  for (const day of saleDays) points.get(bucketStart(day))!.vendas++;
  return { granularity: daily ? 'dia' : 'semana', points: [...points.values()] };
}

export interface BreakdownRow {
  conversas: number;
  vendas: number;
  valorCentavos: number;
}

export interface OrigemRow extends BreakdownRow {
  origem: Origem;
}

export interface CampanhaRow extends BreakdownRow {
  name: string;
}

export interface EtapaRow {
  name: string;
  contatos: number;
}

const NO_CAMPAIGN = '__sem_campanha__';

/** Google Ads campaign names the store has spend rows for. Names only: no cost is read. */
async function campaignNames(db: Db, clientId: number): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: adSpend.campaignId, name: adSpend.campaignName })
    .from(adSpend)
    .where(eq(adSpend.clientId, clientId));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Same campaign rules as the admin's weekly report; null for contacts that did not come from an ad. */
function campaignKeyOf(contact: Contact, click: Click | null, names: Map<string, string>): string | null {
  if (contact.origem !== 'anuncio') return null;
  if (click?.campaignId) return click.campaignId;
  const utm = click?.utmCampaign ?? contact.campanha;
  if (!utm) return NO_CAMPAIGN;
  if (names.has(utm)) return utm;
  const lower = utm.toLowerCase();
  for (const [id, name] of names) if (name.toLowerCase() === lower) return id;
  return `utm:${utm}`;
}

function campaignName(key: string, names: Map<string, string>): string {
  if (key === NO_CAMPAIGN) return 'Anúncio (campanha não identificada)';
  if (key.startsWith('utm:')) return key.slice(4);
  return names.get(key) ?? `Campanha ${key}`;
}

/** Most conversations first; ties by value, then by name, so the order never flickers. */
function byConversas<T extends BreakdownRow>(label: (row: T) => string) {
  return (a: T, b: T) => b.conversas - a.conversas || b.valorCentavos - a.valorCentavos || label(a).localeCompare(label(b), 'pt-BR');
}

export interface ResultsReport {
  conversas: number;
  vendas: number;
  valorCentavos: number;
  /** Null when the period has no sales. */
  ticketMedioCentavos: number | null;
  maiorVendaCentavos: number | null;
  /** Share (0 to 1) of the period's contacts now marked "Vendeu"; null when the period has no contacts. */
  taxaConversao: number | null;
  /** Contacts now marked "Não comprou" whose mark fell in the period. */
  naoComprou: number;
  /** Contacts of the period still open, with no "Vendeu" or "Não comprou". */
  pendentes: number;
  series: ResultsSeries;
  origens: OrigemRow[];
  /** Contacts that came from an ad, by campaign. */
  campanhas: CampanhaRow[];
  /** The store's funnel stages in order, then "Sem etapa" when some contact has none; empty when the store has no stages. */
  etapas: EtapaRow[];
}

/**
 * What a store's client sees for a period. Contacts count by the day of their first message and sales by
 * the day they were marked, the same dates as the admin's weekly report. Every query is cut by `client.id`.
 */
export async function resultsReport(db: Db, client: Client, period: ResultsPeriod): Promise<ResultsReport> {
  const from = fromLocal(period.de, client.timezone);
  const to = fromLocal(addDays(period.ate, 1), client.timezone);

  const periodContacts = await db
    .select({ contact: contacts, click: clicks })
    .from(contacts)
    .leftJoin(clicks, eq(clicks.id, contacts.clickId))
    .where(and(eq(contacts.clientId, client.id), gte(contacts.firstMessageAt, from), lt(contacts.firstMessageAt, to)));
  const periodSales = await db
    .select({ sale: sales, contact: contacts, click: clicks })
    .from(sales)
    .innerJoin(contacts, eq(contacts.id, sales.contactId))
    .leftJoin(clicks, eq(clicks.id, contacts.clickId))
    .where(and(eq(sales.clientId, client.id), gte(sales.soldAt, from), lt(sales.soldAt, to)));

  const [lost] = await db
    .select({ total: count() })
    .from(contacts)
    .where(and(eq(contacts.clientId, client.id), eq(contacts.status, 'nao_comprou'), gte(contacts.statusAt, from), lt(contacts.statusAt, to)));

  const valorCentavos = periodSales.reduce((sum, { sale }) => sum + sale.valorCentavos, 0);
  const vendeu = periodContacts.filter(({ contact }) => contact.status === 'vendeu').length;

  const names = await campaignNames(db, client.id);
  const origens = new Map<Origem, OrigemRow>();
  const campanhas = new Map<string, CampanhaRow>();
  const origemRow = (origem: Origem) => origens.get(origem) ?? origens.set(origem, { origem, conversas: 0, vendas: 0, valorCentavos: 0 }).get(origem)!;
  const campanhaRow = (key: string) =>
    campanhas.get(key) ?? campanhas.set(key, { name: campaignName(key, names), conversas: 0, vendas: 0, valorCentavos: 0 }).get(key)!;
  for (const { contact, click } of periodContacts) {
    origemRow(contact.origem).conversas++;
    const key = campaignKeyOf(contact, click, names);
    if (key) campanhaRow(key).conversas++;
  }
  for (const { sale, contact, click } of periodSales) {
    const o = origemRow(contact.origem);
    o.vendas++;
    o.valorCentavos += sale.valorCentavos;
    const key = campaignKeyOf(contact, click, names);
    if (key) {
      const c = campanhaRow(key);
      c.vendas++;
      c.valorCentavos += sale.valorCentavos;
    }
  }

  const stages = await db.select().from(funnelStages).where(eq(funnelStages.clientId, client.id)).orderBy(asc(funnelStages.position), asc(funnelStages.id));
  const etapas: EtapaRow[] = stages.map((st) => ({ name: st.name, contatos: periodContacts.filter(({ contact }) => contact.stageId === st.id).length }));
  const semEtapa = periodContacts.filter(({ contact }) => contact.stageId === null).length;
  if (etapas.length && semEtapa) etapas.push({ name: 'Sem etapa', contatos: semEtapa });

  return {
    conversas: periodContacts.length,
    vendas: periodSales.length,
    valorCentavos,
    ticketMedioCentavos: periodSales.length ? Math.round(valorCentavos / periodSales.length) : null,
    maiorVendaCentavos: periodSales.length ? Math.max(...periodSales.map(({ sale }) => sale.valorCentavos)) : null,
    taxaConversao: periodContacts.length ? vendeu / periodContacts.length : null,
    naoComprou: lost!.total,
    pendentes: periodContacts.filter(({ contact }) => contact.status === 'aberto').length,
    series: buildSeries(
      period,
      periodContacts.map(({ contact }) => localDate(contact.firstMessageAt, client.timezone)),
      periodSales.map(({ sale }) => localDate(sale.soldAt, client.timezone)),
    ),
    origens: [...origens.values()].sort(byConversas((r) => r.origem)),
    campanhas: [...campanhas.values()].sort(byConversas((r) => r.name)),
    etapas,
  };
}
