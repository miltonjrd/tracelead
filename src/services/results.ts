import { and, eq, gte, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contacts, sales, type Client } from '../db/schema.js';
import { addDays, fromLocal, isIsoDate } from '../lib/time.js';

export const MAX_PERIOD_DAYS = 366;
const ATALHOS = { '7': 7, '30': 30, '90': 90 } as const;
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
  return { de: addDays(today, 1 - ATALHOS[atalho]), ate: today, atalho, notice };
}

function daysBetween(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000) + 1;
}

/** The period asked in the URL: a shortcut, or "de" and "ate"; anything else is the last 7 days. */
export function resolveResultsPeriod(query: Record<string, string | undefined>, today: string): ResultsPeriod {
  const atalho = query.atalho;
  if (atalho === '7' || atalho === '30' || atalho === '90') return preset(atalho, today);
  const { de, ate } = query;
  if (!isIsoDate(de) || !isIsoDate(ate)) return preset('7', today);
  if (de > ate) return preset('7', today, 'invertido');
  if (daysBetween(de, ate) > MAX_PERIOD_DAYS) return { de: addDays(ate, 1 - MAX_PERIOD_DAYS), ate, atalho: null, notice: 'limite' };
  return { de, ate, atalho: null, notice: null };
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
  /** Contacts of the period still open, with no "Vendeu" or "Não comprou". */
  pendentes: number;
}

/**
 * What a store's client sees for a period. Contacts count by the day of their first message and sales by
 * the day they were marked, the same dates as the admin's weekly report. Every query is cut by `client.id`.
 */
export async function resultsReport(db: Db, client: Client, period: ResultsPeriod): Promise<ResultsReport> {
  const from = fromLocal(period.de, client.timezone);
  const to = fromLocal(addDays(period.ate, 1), client.timezone);

  const periodContacts = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.clientId, client.id), gte(contacts.firstMessageAt, from), lt(contacts.firstMessageAt, to)));
  const periodSales = await db
    .select()
    .from(sales)
    .where(and(eq(sales.clientId, client.id), gte(sales.soldAt, from), lt(sales.soldAt, to)));

  const valorCentavos = periodSales.reduce((sum, s) => sum + s.valorCentavos, 0);
  const vendeu = periodContacts.filter((c) => c.status === 'vendeu').length;
  return {
    conversas: periodContacts.length,
    vendas: periodSales.length,
    valorCentavos,
    ticketMedioCentavos: periodSales.length ? Math.round(valorCentavos / periodSales.length) : null,
    maiorVendaCentavos: periodSales.length ? Math.max(...periodSales.map((s) => s.valorCentavos)) : null,
    taxaConversao: periodContacts.length ? vendeu / periodContacts.length : null,
    pendentes: periodContacts.filter((c) => c.status === 'aberto').length,
  };
}
