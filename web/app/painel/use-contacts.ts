'use client';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { PanelDto } from '../../../src/services/panelView.js';
import { useRestored } from './restored.js';

export const RETRY_MS = 5_000;

/** What the store reads when no usable answer came back: the text of the Fastify screen. */
export const NETWORK_ERROR = 'Não deu para salvar. Confira a conexão e toque de novo.';

export type Action = 'venda' | 'nao-comprou' | 'reabrir' | 'etapa' | 'origem';

export interface Aviso {
  texto: string;
  /** The contact "Desfazer" opens again. */
  desfazer?: number;
  /** It says something did not happen. */
  erro?: boolean;
}

/** Why an action was not saved. `jaVendido` is a sale that asking again can never make. */
interface Failure {
  erro: string;
  jaVendido?: boolean;
}

let leaving = false;
let loadingLogin = false;

// Next also loads the login on its own, when a reading of a screen is redirected there. Whoever comes
// second would abort the first load, so it is the one refused. Browsers without `navigation` do not.
(globalThis as { navigation?: EventTarget }).navigation?.addEventListener('navigate', (event) => {
  const { destination } = event as Event & { destination: { url: string; sameDocument: boolean } };
  if (destination.sameDocument || new URL(destination.url).pathname !== '/login') return;
  if (loadingLogin) event.preventDefault();
  leaving = loadingLogin = true;
});

/** A session that is gone takes the whole screen to the login, once: a second navigation would abort the first. */
export function toLogin(): void {
  if (!leaving) window.location.assign('/login');
  leaving = true;
}

/**
 * The list on the screen and the actions on its contacts. Nothing moves before the server confirms:
 * every action ends with the list and the marked ones read again from the server.
 */
export function useContacts(inicial: PanelDto) {
  const [dados, setDados] = useState(inicial);
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [moved, setMoved] = useState<number | null>(null);
  const reading = useRef(0);
  /** While a window is open the rows stay put; a reading that arrives meanwhile waits here. */
  const held = useRef<{ show?: () => void } | null>(null);
  /** The search of the address asked by a filter or a page and not shown yet. */
  const [wanted, setWanted] = useState<string | null>(null);
  const pending = useRef<{ search: string; chosen: boolean; stop: () => void } | null>(null);
  /** How many filters and pages were asked, to drop what an older tap still brings. */
  const asked = useRef(0);

  const put = (next: PanelDto) => {
    if (held.current) held.current.show = () => setDados(next);
    else setDados(next);
  };

  /**
   * Reads the list of a filter or page. Rows, address and remembered filters change only when it
   * arrives; one that fails is asked again, without a word, until another is chosen or the screen is
   * left. `chosen` is false for back and forward, whose address is already in the history.
   */
  function show(search: string, chosen = true) {
    pending.current?.stop();
    asked.current++;
    reading.current++;
    if (held.current) held.current.show = undefined;
    const abort = new AbortController();
    let timer: number | undefined;
    pending.current = {
      search,
      chosen,
      stop: () => {
        abort.abort();
        window.clearTimeout(timer);
      },
    };
    setWanted(search);
    const arrive = (next: PanelDto) => {
      pending.current = null;
      // The list and the remembered filters first: the address only changes once both are in place.
      flushSync(() => {
        setWanted(null);
        setErrors({});
        setMoved(null);
        setDados(next);
      });
      if (!chosen) return;
      const to = `/painel${search}`;
      // Choosing what is already in the address adds nothing to go back to.
      if (to === `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', to);
      else window.history.pushState(null, '', to);
    };
    const ask = async () => {
      try {
        const res = await fetch(`/painel/api/contatos${search}`, { cache: 'no-store', signal: abort.signal });
        if (res.status === 401) return toLogin();
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as PanelDto;
        if (abort.signal.aborted) return;
        if (held.current) held.current.show = () => arrive(next);
        else arrive(next);
      } catch {
        if (!abort.signal.aborted) timer = window.setTimeout(ask, RETRY_MS);
      }
    };
    void ask();
  }

  useEffect(() => {
    const back = () => show(window.location.search, false);
    window.addEventListener('popstate', back);
    return () => {
      window.removeEventListener('popstate', back);
      pending.current?.stop();
    };
  }, []);

  useRestored(inicial, () => show(window.location.search, false));

  async function reread() {
    // A filter on its way is asked again, so that what it brings already holds the action.
    if (pending.current) return show(pending.current.search, pending.current.chosen);
    const mine = ++reading.current;
    try {
      const res = await fetch(`/painel/api/contatos${window.location.search}`, { cache: 'no-store' });
      if (res.status === 401) return toLogin();
      if (!res.ok) return;
      const next = (await res.json()) as PanelDto;
      // An older reading that arrives late must not undo a newer one.
      if (mine !== reading.current) return;
      put(next);
    } catch {
      /* the list stays as it was; the next action or reload reads it again */
    }
  }

  /**
   * Shows the first page of the filters in place, at `href`. Nothing changes, address included, until
   * the reading arrives; one that fails leaves the screen as it was.
   */
  async function showFirstPage(href: string) {
    const seen = reading.current;
    const before = asked.current;
    try {
      const res = await fetch(`/painel/api/contatos${new URL(href, window.location.href).search}`, { cache: 'no-store' });
      if (res.status === 401) return toLogin();
      if (!res.ok) return;
      const next = (await res.json()) as PanelDto;
      // A filter or page was chosen after the tap: that is the one to show.
      if (asked.current !== before) return;
      window.history.replaceState(null, '', href);
      // An action read the list at the old address meanwhile: read again, now at the new one.
      if (reading.current !== seen) return reread();
      reading.current++;
      put(next);
    } catch {
      /* the list and the announcement stay; the store taps again */
    }
  }

  /** Runs one action; the answer is why it was not saved, or null. */
  async function request(id: number, acao: Action, body: Record<string, unknown>): Promise<Failure | null> {
    try {
      const res = await fetch(`/painel/api/contatos/${id}/${acao}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (res.status === 401) {
        toLogin();
        return null;
      }
      const reply = (await res.json()) as { mensagem?: string; desfazer?: number; erro?: string; jaVendido?: boolean };
      if (!res.ok) return { erro: reply.erro ?? NETWORK_ERROR, jaVendido: reply.jaVendido };
      setAviso(reply.mensagem ? { texto: reply.mensagem, desfazer: reply.desfazer } : null);
      if (acao !== 'etapa' && acao !== 'origem') setMoved(id);
      return null;
    } catch {
      return { erro: NETWORK_ERROR };
    }
  }

  /**
   * `quiet` says whether the caller's window is still there to show the error; if not, it goes to the
   * contact. `done` closes that window: the action was saved, or can never be.
   */
  async function act(id: number, acao: Action, body: Record<string, unknown> = {}, opts: { quiet?: () => boolean; done?: () => void } = {}): Promise<string | null> {
    setBusy((now) => new Set(now).add(id));
    setErrors(({ [id]: _, ...rest }) => rest);
    const failure = await request(id, acao, body);
    const error = failure?.erro ?? null;
    // The screen is on its way to the login: nothing more to ask or to draw.
    if (leaving) return error;
    if (failure === null) opts.done?.();
    else if (failure.jaVendido) {
      // On the screen and not on the row: a contact sold on another day has no row to carry it.
      setAviso({ texto: failure.erro, erro: true });
      opts.done?.();
    } else {
      setAviso(null);
      if (!opts.quiet?.()) setErrors((now) => ({ ...now, [id]: failure.erro }));
    }
    await reread();
    setBusy((now) => new Set([...now].filter((other) => other !== id)));
    return error;
  }

  function hold() {
    held.current ??= {};
  }

  function release() {
    const waiting = held.current?.show;
    held.current = null;
    waiting?.();
  }

  return { dados, wanted, busy, errors, aviso, moved, act, show, showFirstPage, hold, release };
}
