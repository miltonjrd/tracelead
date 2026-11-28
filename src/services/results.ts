import { addDays, isIsoDate } from '../lib/time.js';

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
