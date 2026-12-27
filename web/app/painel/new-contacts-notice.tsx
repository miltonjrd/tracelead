// @jsxRuntime automatic
'use client';
import useSWR from 'swr';
import { listHref, type PanelDto } from '../../../src/services/panelView.js';
import { explicitHref } from './filter-bar.js';
import { getJson, retryEvery } from './reading.js';

export const NEW_CONTACTS_POLL_MS = 15_000;

type Props = Pick<PanelDto, 'agora' | 'filtros' | 'porPagina' | 'sort'> & {
  /** Reads and shows the first page at this address, without loading the screen again. */
  onShow: (href: string) => void;
};

/**
 * Asks how many contacts arrived since the list was read, every 15 s while the tab is visible and at
 * once when it comes back. It only announces them: the rows move when the store asks for them.
 */
export function NewContactsNotice({ agora, filtros, porPagina, sort, onShow }: Props) {
  const query = new URLSearchParams({ ...filtros, desde: String(agora) }).toString();
  // The key carries the instant of the reading: a count belongs to one reading, and a newer one already holds those contacts.
  const { data } = useSWR(`/painel/api/contatos/novos?${query}`, getJson<{ novos: number }>, {
    refreshInterval: NEW_CONTACTS_POLL_MS,
    // The list has just been read: the first question waits its turn.
    revalidateOnMount: false,
    // And one at once when the tab comes back.
    focusThrottleInterval: 0,
    dedupingInterval: 0,
    // A failure is silent: the count stays and the next question comes in 15 s.
    onErrorRetry: retryEvery(NEW_CONTACTS_POLL_MS),
  });
  const novos = data?.novos ?? 0;
  const show = () => onShow(explicitHref(listHref({ ...filtros, origem: filtros.origem as never, size: porPagina, sort }, 1)));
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
