// @jsxRuntime automatic
import type { FormEvent } from 'react';
import type { Period } from '../../../src/services/analysisView.js';

const SHORTCUTS = [
  ['ontem', 'Ontem'],
  ['7', '7 dias'],
  ['30', '30 dias'],
] as const;

interface Props {
  title: string;
  base: string;
  period: Period;
  error: string | null;
  /** Changes the address without loading a page. */
  go: (href: string) => void;
}

/** Title, the Ontem / 7 dias / 30 dias shortcuts and the De / Até form of the screens that work on a period. */
export function PeriodHead({ title, base, period, error, go }: Props) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const typed = new FormData(e.currentTarget);
    go(`${base}?${new URLSearchParams({ de: String(typed.get('de')), ate: String(typed.get('ate')) })}`);
  }

  return (
    <>
      <div className="page-head">
        <h1>{title}</h1>
        <div className="segmented">
          {SHORTCUTS.map(([key, label]) => (
            <a key={key} className={period.atalho === key ? 'active' : ''} href={`${base}?atalho=${key}`}>
              {label}
            </a>
          ))}
        </div>
      </div>
      {error && (
        <p className="flash flash-erro" role="alert">
          {error}
        </p>
      )}
      <form className="row period-form" onSubmit={submit}>
        <label>
          De
          <input type="date" name="de" defaultValue={period.de} required />
        </label>
        <label>
          Até
          <input type="date" name="ate" defaultValue={period.ate} required />
        </label>
        <button className="btn btn-secondary" type="submit">
          Ver
        </button>
      </form>
    </>
  );
}
