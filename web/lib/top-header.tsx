'use client';
import { ChevronDownIcon } from '@radix-ui/react-icons';
import { usePathname } from 'next/navigation.js';
import { useEffect, useRef } from 'react';
import useSWR from 'swr';
import type { ConnectionChip } from './connection.js';
import { getJson, retryEvery } from '../app/painel/reading.js';

/** A connection that is well is asked about less often than one that is not. */
const POLL_OK_MS = 30_000;
const POLL_MS = 5_000;

interface Estado {
  data: string;
  chip: ConnectionChip | null;
}

interface Props {
  /** Where the store's day and connection are read; null on a screen of no store. */
  url: string | null;
  data: string;
  /** What opens the menu: the store in the panel, the user in the admin. */
  nome: string;
  /** Said inside the menu, when the name outside is not the user's. */
  usuario?: string;
}

/** Today and the WhatsApp connection on the left; the account menu on the right. */
export function TopHeader({ url, data, nome, usuario }: Props) {
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  // The layout stays while the screens change, so the header reads for itself: on each screen and from time to time.
  const { data: estado = { data, chip: null }, mutate } = useSWR(url, getJson<Estado>, {
    refreshInterval: (last) => (last && (!last.chip || last.chip.tone === 'ok') ? POLL_OK_MS : POLL_MS),
    // The last reading stays on screen until one arrives.
    onErrorRetry: retryEvery(POLL_MS),
  });
  const read = useRef(path);
  useEffect(() => {
    // On mount SWR reads already; a new screen asks again.
    if (read.current === path) return;
    read.current = path;
    void mutate();
  }, [path, mutate]);

  // A <details> opens by itself, without script; closing on Esc, on a tap outside and on a new screen is added here.
  useEffect(() => {
    const close = () => menu.current?.removeAttribute('open');
    const outside = (e: PointerEvent) => void (menu.current?.contains(e.target as Node) || close());
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !menu.current?.open) return;
      close();
      menu.current.querySelector('summary')?.focus();
    };
    close();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [path]);

  return (
    <header className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 border-0 border-b border-solid border-(--border) bg-white px-4 py-2">
      <span className="topbar-date muted">{estado.data}</span>
      {estado.chip && (
        <span className={`chip chip-${estado.chip.tone}`} role="status">
          {estado.chip.label}
        </span>
      )}
      <details className="store-menu relative ml-auto min-w-0" ref={menu}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden">
          <span className="store-name [overflow-wrap:anywhere]">{nome}</span>
          <ChevronDownIcon className="shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none [[open]_&]:rotate-180" aria-hidden />
        </summary>
        <form method="post" action="/logout" className="absolute top-full right-0 z-20 m-0 flex min-w-52 flex-col rounded-xl border border-solid border-(--border) bg-white p-1.5 shadow-lg">
          {usuario !== undefined && <span className="muted small px-3 py-1">{usuario}</span>}
          <a className="flex min-h-11 cursor-pointer items-center rounded-lg border-0 bg-transparent px-3 text-left [font:inherit] no-underline !text-(--text) hover:bg-(--surface-2)" href="/senha">
            Trocar senha
          </a>
          <button className="flex min-h-11 cursor-pointer items-center rounded-lg border-0 bg-transparent px-3 text-left [font:inherit] no-underline !text-(--text) hover:bg-(--surface-2)" type="submit">
            Sair
          </button>
        </form>
      </details>
    </header>
  );
}
