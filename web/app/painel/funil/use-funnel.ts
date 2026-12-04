'use client';
import { useRouter } from 'next/navigation.js';
import { useEffect, useRef, useState } from 'react';
import type { StageDto } from '../../../../src/services/funnel.js';
import { useRestored } from '../restored.js';
import { NETWORK_ERROR, toLogin } from '../use-contacts.js';

export interface Notice {
  /** What the last action says when it was saved. */
  ok?: string;
  erro?: string;
  /** The stage the error belongs to; without one it goes beside the form. */
  etapa?: number;
}

/**
 * The stages on the screen and the writes on them, one at a time. Nothing moves before the server answers,
 * and the answer carries the list read again; a write that gets no usable answer leaves the list as it is.
 */
export function useFunnel(inicial: StageDto[]) {
  const [etapas, setEtapas] = useState(inicial);
  const [aviso, setAviso] = useState<Notice>({});
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const router = useRouter();
  useRestored(inicial, () => router.refresh());
  // The list the server reads again replaces the one on the screen.
  useEffect(() => setEtapas(inicial), [inicial]);

  /** `path` is what follows `/painel/api/funil`; true means it was saved. */
  async function act(path: string, body: Record<string, unknown> = {}, etapa?: number): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setAviso({});
    try {
      const res = await fetch(`/painel/api/funil${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      // On the way to the login nothing more is drawn, so the controls stay as they are.
      if (res.status === 401) {
        toLogin();
        return false;
      }
      if (!res.ok && res.status !== 422) throw new Error(String(res.status));
      const reply = (await res.json()) as { etapas: StageDto[]; mensagem?: string; erro?: string };
      setEtapas(reply.etapas);
      // A stage that is gone has no row to carry its message.
      setAviso(res.ok ? { ok: reply.mensagem } : { erro: reply.erro, etapa: reply.etapas.some((s) => s.id === etapa) ? etapa : undefined });
      running.current = false;
      setBusy(false);
      return res.ok;
    } catch {
      setAviso({ erro: NETWORK_ERROR, etapa });
      running.current = false;
      setBusy(false);
      return false;
    }
  }

  return { etapas, aviso, busy, act };
}
