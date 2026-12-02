// @jsxRuntime automatic
'use client';
import { useEffect } from 'react';
import type { ResultsDto } from '../../../../src/services/resultsDto.js';
import { encodePeriod, periodCookieName } from '../../../lib/period.js';

const YEAR_S = 365 * 24 * 60 * 60;

/**
 * Keeps the period on the screen in this store's cookie, for `proxy.ts` to reopen it from the menu. A
 * period shown with a notice leaves the one kept before.
 */
export function PeriodMemory({ clientId, periodo }: { clientId: number; periodo: ResultsDto['periodo'] }) {
  const value = encodePeriod(periodo);
  useEffect(() => {
    if (!value) return;
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    try {
      document.cookie = `${periodCookieName(clientId)}=${encodeURIComponent(value)}; Path=/painel; Max-Age=${YEAR_S}; SameSite=Lax${secure}`;
    } catch {
      /* a browser that refuses cookies only loses the memory */
    }
  }, [clientId, value]);
  return null;
}
