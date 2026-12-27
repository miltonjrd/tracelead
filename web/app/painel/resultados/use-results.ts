'use client';
import { useEffect, useState } from 'react';
import type { ResultsDto } from '../../../../src/services/resultsDto.js';
import { useRestored } from '../restored.js';
import { useLastAsked } from '../reading.js';

/** The address of the period on the screen: the shortcut, or the two dates. */
const address = ({ atalho, de, ate }: ResultsDto['periodo']) => `/painel/resultados?${new URLSearchParams(atalho ? { atalho } : { de, ate })}`;

/**
 * The period on the screen and the readings that change it. Numbers, marked shortcut and address stay as
 * they are until a reading arrives; one that fails is asked again, without a word, until another period is
 * chosen or the screen is left.
 */
export function useResults(inicial: ResultsDto) {
  const [leitura, setLeitura] = useState({ dados: inicial, vez: 0 });
  const ask = useLastAsked<ResultsDto>();

  /** `chosen` is true for a period picked on the screen, which goes to the history; back and forward are already there. */
  function read(search: string, chosen: boolean) {
    ask(`/painel/api/resultados${search}`, (dados, again) => {
      if (chosen) {
        const to = address(dados.periodo);
        // Choosing the period already in the address adds nothing to go back to.
        if (to === `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', to);
        else window.history.pushState(null, '', to);
      }
      // `vez` puts the dates back in the fields; the fresh numbers of the same period leave what is being typed.
      setLeitura(({ vez }) => ({ dados, vez: again ? vez : vez + 1 }));
    });
  }

  useEffect(() => {
    const back = () => read(window.location.search, false);
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  useRestored(inicial, () => read(window.location.search, false));

  return { ...leitura, choose: (query: URLSearchParams) => read(`?${query}`, true) };
}
