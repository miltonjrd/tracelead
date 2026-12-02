'use client';
import { useRef, useState } from 'react';
import type { PanelDto } from '../../../src/services/panelView.js';

/** What the store reads when no usable answer came back: the text of the Fastify screen. */
export const NETWORK_ERROR = 'Não deu para salvar. Confira a conexão e toque de novo.';

export type Action = 'venda' | 'nao-comprou' | 'reabrir' | 'etapa' | 'origem';

export interface Aviso {
  texto: string;
  /** The contact "Desfazer" opens again. */
  desfazer?: number;
}

let leaving = false;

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
  const held = useRef<{ next?: PanelDto } | null>(null);

  async function reread() {
    const mine = ++reading.current;
    try {
      const res = await fetch(`/painel/api/contatos${window.location.search}`, { cache: 'no-store' });
      if (res.status === 401) return toLogin();
      if (!res.ok) return;
      const next = (await res.json()) as PanelDto;
      // An older reading that arrives late must not undo a newer one.
      if (mine !== reading.current) return;
      if (held.current) held.current.next = next;
      else setDados(next);
    } catch {
      /* the list stays as it was; the next action or reload reads it again */
    }
  }

  /** Runs one action; the answer is the error to show, or null when it was saved. */
  async function request(id: number, acao: Action, body: Record<string, unknown>): Promise<string | null> {
    try {
      const res = await fetch(`/painel/api/contatos/${id}/${acao}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (res.status === 401) {
        toLogin();
        return null;
      }
      const reply = (await res.json()) as { mensagem?: string; desfazer?: number; erro?: string };
      if (!res.ok) return reply.erro ?? NETWORK_ERROR;
      setAviso(reply.mensagem ? { texto: reply.mensagem, desfazer: reply.desfazer } : null);
      if (acao !== 'etapa' && acao !== 'origem') setMoved(id);
      return null;
    } catch {
      return NETWORK_ERROR;
    }
  }

  /** `quiet` says whether the caller's window is still there to show the error; if not, it goes to the contact. */
  async function act(id: number, acao: Action, body: Record<string, unknown> = {}, opts: { quiet?: () => boolean; saved?: () => void } = {}): Promise<string | null> {
    setBusy((now) => new Set(now).add(id));
    setErrors(({ [id]: _, ...rest }) => rest);
    const error = await request(id, acao, body);
    // The screen is on its way to the login: nothing more to ask or to draw.
    if (leaving) return error;
    if (error === null) opts.saved?.();
    else {
      setAviso(null);
      if (!opts.quiet?.()) setErrors((now) => ({ ...now, [id]: error }));
    }
    await reread();
    setBusy((now) => new Set([...now].filter((other) => other !== id)));
    return error;
  }

  function hold() {
    held.current ??= {};
  }

  function release() {
    const next = held.current?.next;
    held.current = null;
    if (next) setDados(next);
  }

  return { dados, busy, errors, aviso, moved, act, hold, release };
}
