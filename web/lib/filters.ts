import { PAGE_SIZES, parsePanelQuery } from '../../src/services/panel.js';

/** What a filter box can hold, by the names the list address uses. The page is never one of them. */
export const FILTER_KEYS = ['q', 'origem', 'etapa', 'de', 'ate', 'por'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export type Filters = Partial<Record<FilterKey, string>>;

/** One cookie per store, so two stores in the same browser never share filters. */
export const filtersCookieName = (clientId: number) => `tl-filtros-${clientId}`;

/** The filters of an address or a cookie that are worth keeping: valid and not empty, by the rule of `listPanel`. */
function valid(raw: Record<string, unknown>, stageIds?: readonly number[]): Filters {
  const q = parsePanelQuery(raw);
  const size = Number(raw.por);
  const kept: Filters = {
    q: q.q,
    origem: q.origem,
    // A stage that was deleted since the filters were saved filters nothing out but the whole list.
    etapa: stageIds && q.etapa && q.etapa !== 'sem' && !stageIds.includes(Number(q.etapa)) ? '' : q.etapa,
    de: q.de,
    ate: q.ate,
    por: (PAGE_SIZES as readonly number[]).includes(size) ? String(size) : '',
  };
  return Object.fromEntries(FILTER_KEYS.filter((k) => kept[k]).map((k) => [k, kept[k]!]));
}

/** The cookie value for the filters of the screen; empty when there is nothing to remember. */
export function encodeFilters(query: Record<string, unknown>): string {
  return new URLSearchParams(valid(query)).toString();
}

/**
 * The filters in a cookie value. Only the invalid ones are dropped, the rest stay. With the ids of the
 * store's stages, a stage that no longer exists is dropped too.
 */
export function decodeFilters(value: string | undefined, stageIds?: readonly number[]): Filters {
  if (!value) return {};
  return valid(Object.fromEntries(new URLSearchParams(value)), stageIds);
}
