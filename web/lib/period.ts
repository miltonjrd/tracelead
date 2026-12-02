import { resolveResultsPeriod, type ResultsPeriod } from '../../src/services/results.js';

/** One cookie per store, so two stores in the same browser never share a period. */
export const periodCookieName = (clientId: number) => `tl-periodo-${clientId}`;

/**
 * The cookie value for the period on the screen: the shortcut, which the next visit counts from its own
 * today, or the two dates. A period shown with a notice is not what was asked, so it gives nothing to keep.
 */
export function encodePeriod({ atalho, de, ate, aviso }: Pick<ResultsPeriod, 'atalho' | 'de' | 'ate'> & { aviso: ResultsPeriod['notice'] }): string {
  if (aviso) return '';
  return new URLSearchParams(atalho ? { atalho } : { de, ate }).toString();
}

/** The address parameters of a cookie value; empty when it is not a period that shows as it was kept. */
export function decodePeriod(value: string | undefined): Record<string, string> {
  const kept = new URLSearchParams(value ?? '');
  const atalho = kept.get('atalho');
  const de = kept.get('de') ?? '';
  const ate = kept.get('ate') ?? '';
  // The day does not matter: it only tells whether the resolver takes the value as it is.
  const period = resolveResultsPeriod(atalho ? { atalho } : { de, ate }, '2000-01-01');
  if (atalho) return period.atalho === atalho ? { atalho } : {};
  return !period.notice && period.de === de && period.ate === ate ? { de, ate } : {};
}
