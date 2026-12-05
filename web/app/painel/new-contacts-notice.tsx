// @jsxRuntime automatic
'use client';
import { useEffect, useState } from 'react';
import { listHref, type PanelDto } from '../../../src/services/panelView.js';
import { explicitHref } from './filter-bar.js';
import { toLogin } from './use-contacts.js';

export const NEW_CONTACTS_POLL_MS = 15_000;

type Props = Pick<PanelDto, 'agora' | 'filtros' | 'porPagina'> & {
  /** Reads and shows the first page at this address, without loading the screen again. */
  onShow: (href: string) => void;
};

/**
 * Asks how many contacts arrived since the list was read, every 15 s while the tab is visible and at
 * once when it comes back. It only announces them: the rows move when the store asks for them.
 */
export function NewContactsNotice({ agora, filtros, porPagina, onShow }: Props) {
  const [found, setFound] = useState({ desde: agora, novos: 0 });
  const query = new URLSearchParams({ ...filtros, desde: String(agora) }).toString();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const wait = () => {
      clearTimeout(timer);
      if (!over && document.visibilityState === 'visible') timer = setTimeout(ask, NEW_CONTACTS_POLL_MS);
    };
    async function ask() {
      clearTimeout(timer);
      try {
        const res = await fetch(`/painel/api/contatos/novos?${query}`, { cache: 'no-store' });
        if (res.status === 401) return toLogin();
        if (res.ok) {
          const { novos } = (await res.json()) as { novos: number };
          if (!over) setFound({ desde: agora, novos });
        }
      } catch {
        /* silent: the screen stays as it is and the next question comes in 15 s */
      }
      wait();
    }
    const visibility = () => (document.visibilityState === 'visible' ? void ask() : clearTimeout(timer));
    document.addEventListener('visibilitychange', visibility);
    wait();
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [query, agora]);

  // A count belongs to one reading of the list; a newer reading already holds those contacts.
  const novos = found.desde === agora ? found.novos : 0;
  const show = () => onShow(explicitHref(listHref({ ...filtros, origem: filtros.origem as never, size: porPagina }, 1)));
  return (
    <div role="status">
      {novos > 0 && (
        <p>
          <button className="btn btn-secondary btn-small" type="button" onClick={show}>
            {novos === 1 ? '1 novo contato' : `${novos} novos contatos`}
          </button>
        </p>
      )}
    </div>
  );
}
