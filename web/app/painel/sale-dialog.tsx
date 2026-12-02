// @jsxRuntime automatic
'use client';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import type { RowDto } from '../../../src/services/panelView.js';

/** Digits fill in from the cents, so typing 125090 shows 1.250,90: the mask of `public/app.js`. */
export function maskMoney(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return '';
  const padded = digits.padStart(3, '0');
  return `${padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${padded.slice(-2)}`;
}

interface Props {
  row: RowDto;
  busy: boolean;
  /** Records the sale; the answer is why it did not happen, or null. */
  onConfirm: (valor: string) => Promise<string | null>;
  onClose: () => void;
}

/** "Registrar venda": a modal `<dialog>` that stays open until the sale is saved or given up. */
export function SaleDialog({ row, busy, onConfirm, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [valor, setValor] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    input.current?.focus();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setError(await onConfirm(valor));
  }
  // A click on the backdrop lands on the dialog itself.
  const backdrop = (e: MouseEvent) => {
    if (e.target === dialog.current) dialog.current?.close();
  };

  return (
    <dialog ref={dialog} className="modal" aria-labelledby={`venda-title-${row.id}`} onClose={onClose} onClick={backdrop}>
      <form className="sale-form" onSubmit={submit}>
        <h3 id={`venda-title-${row.id}`}>Registrar venda</h3>
        {error && (
          <p className="flash flash-erro" role="alert">
            {error}
          </p>
        )}
        {/* The name, only when the title is a name and not the phone. */}
        <label htmlFor={`valor-${row.id}`}>{`Valor da venda${row.telefone ? ` para ${row.titulo}` : ''}`}</label>
        <span className="money">
          <span className="money-sign" aria-hidden="true">
            R$
          </span>
          <input ref={input} id={`valor-${row.id}`} name="valor" inputMode="decimal" autoComplete="off" placeholder="0,00" value={valor} onChange={(e) => setValor(maskMoney(e.target.value))} />
        </span>
        <div className="modal-actions">
          <button className="btn btn-secondary" type="button" onClick={() => dialog.current?.close()}>
            Cancelar
          </button>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            Confirmar
          </button>
        </div>
      </form>
    </dialog>
  );
}
