'use client';
import { useEffect, useRef, useState } from 'react';
import type { ResultsDto } from '../../../../src/services/resultsDto.js';
import { useRestored } from '../restored.js';
import { toLogin } from '../use-contacts.js';

export const RETRY_MS = 5_000;

/** The address of the period on the screen: the shortcut, or the two dates. */
const address = ({ atalho, de, ate }: ResultsDto['periodo']) => `/painel/resultados?${new URLSearchParams(atalho ? { atalho } : { de, ate })}`;

/**
 * The period on the screen and the readings that change it. Numbers, marked shortcut and address stay as
 * they are until a reading arrives; one that fails is asked again, without a word, until another period is
 * chosen or the screen is left.
 */
export function useResults(inicial: ResultsDto) {
  const [leitura, setLeitura] = useState({ dados: inicial, vez: 0 });
  const stop = useRef<() => void>(() => {});

  /** `chosen` is true for a period picked on the screen, which goes to the history; back and forward are already there. */
  function read(search: string, chosen: boolean) {
    stop.current();
    const abort = new AbortController();
    let timer: number | undefined;
    stop.current = () => {
      abort.abort();
      window.clearTimeout(timer);
    };
    const ask = async () => {
      try {
        const res = await fetch(`/painel/api/resultados${search}`, { cache: 'no-store', signal: abort.signal });
        if (res.status === 401) return toLogin();
        if (!res.ok) throw new Error(String(res.status));
        const dados = (await res.json()) as ResultsDto;
        if (abort.signal.aborted) return;
        if (chosen) {
          const to = address(dados.periodo);
          // Choosing the period already in the address adds nothing to go back to.
          if (to === `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', to);
          else window.history.pushState(null, '', to);
        }
        setLeitura(({ vez }) => ({ dados, vez: vez + 1 }));
      } catch {
        if (!abort.signal.aborted) timer = window.setTimeout(ask, RETRY_MS);
      }
    };
    void ask();
  }

  useEffect(() => {
    const back = () => read(window.location.search, false);
    window.addEventListener('popstate', back);
    return () => {
      window.removeEventListener('popstate', back);
      stop.current();
    };
  }, []);

  useRestored(inicial, () => read(window.location.search, false));

  return { ...leitura, choose: (query: URLSearchParams) => read(`?${query}`, true) };
}
