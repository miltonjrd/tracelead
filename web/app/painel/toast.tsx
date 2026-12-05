// @jsxRuntime automatic
'use client';
import { useEffect, useRef, useState } from 'react';
import type { Aviso } from './use-contacts.js';

/** The confirmation of a mark, or its final refusal, fixed on screen; it leaves on its own after 8 s. */
export function Toast({ aviso, busy, onUndo }: { aviso: Aviso | null; busy: ReadonlySet<number>; onUndo: (id: number) => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [gone, setGone] = useState<Aviso | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!aviso || !el) return;
    // Focus follows the mark, so a keyboard or a screen reader is not left where the row was.
    el.focus({ preventScroll: true });
    const timer = setTimeout(() => {
      // Tabbing to "Desfazer" keeps it on screen.
      if (!el.contains(document.activeElement) || document.activeElement === el) setGone(aviso);
    }, 8000);
    return () => clearTimeout(timer);
  }, [aviso]);

  const shown = aviso && aviso !== gone ? aviso : null;
  const undo = shown?.desfazer;
  return (
    <p ref={ref} id="painel-aviso" className={`flash ${shown?.erro ? 'flash-erro' : 'flash-ok'} aviso`} role="status" aria-live="polite" tabIndex={-1} hidden={!shown}>
      {shown?.texto}
      {undo !== undefined && (
        <button className="btn-link aviso-undo" type="button" disabled={busy.has(undo)} onClick={() => onUndo(undo)}>
          Desfazer
        </button>
      )}
    </p>
  );
}
