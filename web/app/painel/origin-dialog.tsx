// @jsxRuntime automatic
'use client';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { RowDto } from '../../../src/services/panelView.js';
import { ORIGEM_LABEL, ORIGENS_MANUAIS } from '../../../src/views/labels.js';
import { Select } from '../../lib/select.js';

interface Props {
  row: RowDto;
  busy: boolean;
  /** Records the origin; the answer is why it did not happen, or null. */
  onChoose: (origem: string) => Promise<string | null>;
  onClose: () => void;
}

/** "Alterar origem": as today, choosing is saving. */
export function OriginDialog({ row, busy, onChoose, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function choose(origem: string) {
    setError(null);
    setError(await onChoose(origem));
  }
  // A click on the backdrop lands on the dialog itself.
  const backdrop = (e: MouseEvent) => {
    if (e.target === dialog.current) dialog.current?.close();
  };

  return (
    <dialog ref={dialog} className="modal" aria-labelledby={`origem-title-${row.id}`} onClose={onClose} onClick={backdrop}>
      <form className="origem" onSubmit={(e) => e.preventDefault()}>
        <h3 id={`origem-title-${row.id}`}>Alterar origem</h3>
        {error && (
          <p className="flash flash-erro" role="alert">
            {error}
          </p>
        )}
        <label htmlFor={`origem-${row.id}`}>{`Como conheceu ${row.titulo}?`}</label>
        <Select
          id={`origem-${row.id}`}
          name="origem"
          className="w-full"
          defaultValue={row.origem.valor}
          disabled={busy}
          onChange={choose}
          options={[
            // An ad contact without a tracked click shows what it is; choosing it back is not offered.
            ...(row.origem.valor === 'anuncio' ? [{ value: 'anuncio', label: ORIGEM_LABEL.anuncio, disabled: true }] : []),
            ...ORIGENS_MANUAIS.map((o) => ({ value: o, label: ORIGEM_LABEL[o] })),
          ]}
        />
        <div className="modal-actions">
          <button className="btn btn-secondary" type="button" onClick={() => dialog.current?.close()}>
            Cancelar
          </button>
        </div>
      </form>
    </dialog>
  );
}
