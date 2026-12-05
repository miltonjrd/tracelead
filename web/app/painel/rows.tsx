// @jsxRuntime automatic
import type { FormEvent, ReactNode } from 'react';
import type { PanelDto, RowDto } from '../../../src/services/panelView.js';

// The classes and structure of the contact and ledger rows of the removed Fastify screen, so app.css
// styles them unchanged. The rows only draw what the DTO says.

interface RowProps {
  row: RowDto;
  etapas: PanelDto['etapas'];
  /** An action of this contact is on its way: none of its controls answers. */
  busy?: boolean;
  /** Why the last action of this contact did not happen. */
  error?: string;
  /** It has just changed lists. */
  moved?: boolean;
  onUndo?: () => void;
}

interface ContactProps extends RowProps {
  onSell?: () => void;
  /** The contact's windows go inside its row, as today: they take the type size of the table. */
  saleWindow?: ReactNode;
  onOrigin?: () => void;
  originWindow?: ReactNode;
  onNotBought?: () => void;
  onStage?: (etapa: string) => void;
}

/** The forms keep the structure the stylesheet expects; with JavaScript the screen sends them itself. */
const send = (act?: () => void) => (e: FormEvent) => {
  e.preventDefault();
  act?.();
};

export function ContactRow({ row, etapas, busy, error, moved, onSell, saleWindow, onOrigin, originWindow, onNotBought, onStage }: ContactProps) {
  return (
    <tr className={`contact-row${moved ? ' moved' : ''}`} id={`contato-${row.id}`}>
      <td data-label="Contato">
        <strong>{row.titulo}</strong>
        {row.telefone && (
          <a className="muted phone" href={row.linkWhatsApp}>
            {row.telefone}
          </a>
        )}
      </td>
      <td data-label="Origem">
        <span className={`badge badge-${row.origem.valor}`}>{row.origem.rotulo}</span>
        {row.origem.editavel && (
          <>
            <button className="btn-link origem-open" type="button" disabled={busy} onClick={onOrigin}>
              Alterar origem
            </button>
            {originWindow}
          </>
        )}
      </td>
      {etapas.length > 0 && (
        <td data-label="Etapa">
          <form className="stage-pick" onSubmit={send()}>
            <label className="sr-only" htmlFor={`etapa-${row.id}`}>
              Etapa do funil de {row.titulo}
            </label>
            <select id={`etapa-${row.id}`} name="etapa" value={row.etapaId ?? ''} disabled={busy} onChange={(e) => onStage?.(e.target.value)}>
              <option value="">Sem etapa</option>
              {etapas.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.nome}
                </option>
              ))}
            </select>
          </form>
        </td>
      )}
      <td data-label="Data de contato" className="meta">
        {row.quando}
        {row.saiDaLista && (
          <>
            {' · '}
            <span className="expiry">{row.saiDaLista}</span>
          </>
        )}
      </td>
      <td data-label="Ação">
        <div className="actions">
          <button className="btn btn-primary" type="button" disabled={busy} onClick={onSell}>
            Vendeu
          </button>
          {saleWindow}
          <form onSubmit={send(onNotBought)}>
            <button className="btn btn-secondary" type="submit" disabled={busy}>
              Não comprou
            </button>
          </form>
        </div>
        {error && (
          <p className="flash flash-erro" role="alert">
            {error}
          </p>
        )}
      </td>
    </tr>
  );
}

/** A marked contact is one ruled line of the ledger: who, what, how much, undo. */
export function LedgerRow({ row, etapas, busy, error, moved, onUndo }: RowProps) {
  const stage = etapas.find((st) => st.id === row.etapaId);
  return (
    <li className={`ledger-row${stage ? ' has-stage' : ''}${moved ? ' moved' : ''}`} id={`contato-${row.id}`}>
      <strong className="ledger-who">{row.titulo}</strong>
      {stage && <span className="badge badge-etapa">{stage.nome}</span>}
      {row.estado === 'vendeu' && row.venda ? (
        <span className="ledger-val status-ok num">Vendeu {row.venda}</span>
      ) : (
        <span className="ledger-val status-no">Não comprou</span>
      )}
      <form className="inline" onSubmit={send(onUndo)}>
        <button className="btn-link" type="submit" disabled={busy}>
          Desfazer
        </button>
      </form>
      {error && (
        <p className="flash flash-erro ledger-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
