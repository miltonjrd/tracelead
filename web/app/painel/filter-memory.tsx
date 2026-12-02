// @jsxRuntime automatic
'use client';
import { useEffect } from 'react';
import { PAGE_SIZE } from '../../../src/services/panel.js';
import type { PanelDto } from '../../../src/services/panelView.js';
import { encodeFilters, filtersCookieName } from '../../lib/filters.js';

const YEAR_S = 365 * 24 * 60 * 60;

/**
 * Keeps the filters of the screen in this store's cookie, for `proxy.ts` to reopen them from the menu.
 * Every change of filter is a new reading of the page. With nothing to remember ("Limpar") the cookie
 * goes away; the page number is never kept.
 */
export function FilterMemory({ clientId, filtros, porPagina }: { clientId: number } & Pick<PanelDto, 'filtros' | 'porPagina'>) {
  const value = encodeFilters({ ...filtros, por: porPagina === PAGE_SIZE ? '' : String(porPagina) });
  useEffect(() => {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    try {
      document.cookie = `${filtersCookieName(clientId)}=${encodeURIComponent(value)}; Path=/painel; Max-Age=${value ? YEAR_S : 0}; SameSite=Lax${secure}`;
    } catch {
      /* a browser that refuses cookies only loses the memory */
    }
  }, [clientId, value]);
  return null;
}
