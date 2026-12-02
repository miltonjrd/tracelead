// @jsxRuntime automatic
import type { PanelDto, RowDto } from '../../../src/services/panelView.js';

// The same classes and structure as `contactCard` and `ledgerRow` in `src/views/panel.ts`, so app.css
// styles both. The rows only draw what the DTO says.

interface RowProps {
  row: RowDto;
  etapas: PanelDto['etapas'];
}

export function ContactRow({ row, etapas }: RowProps) {
  return (
    <tr className="contact-row" id={`contato-${row.id}`}>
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
          <button className="btn-link origem-open" type="button">
            Alterar origem
          </button>
        )}
      </td>
      {etapas.length > 0 && (
        <td data-label="Etapa">
          <form className="stage-pick">
            <label className="sr-only" htmlFor={`etapa-${row.id}`}>
              Etapa do funil de {row.titulo}
            </label>
            <select id={`etapa-${row.id}`} name="etapa" defaultValue={row.etapaId ?? ''}>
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
          <button className="btn btn-primary" type="button">
            Vendeu
          </button>
          <form>
            <button className="btn btn-secondary" type="submit">
              Não comprou
            </button>
          </form>
        </div>
      </td>
    </tr>
  );
}

/** A marked contact is one ruled line of the ledger: who, what, how much, undo. */
export function LedgerRow({ row, etapas }: RowProps) {
  const stage = etapas.find((st) => st.id === row.etapaId);
  return (
    <li className={`ledger-row${stage ? ' has-stage' : ''}`} id={`contato-${row.id}`}>
      <strong className="ledger-who">{row.titulo}</strong>
      {stage && <span className="badge badge-etapa">{stage.nome}</span>}
      {row.estado === 'vendeu' && row.venda ? (
        <span className="ledger-val status-ok num">Vendeu {row.venda}</span>
      ) : (
        <span className="ledger-val status-no">Não comprou</span>
      )}
      <form className="inline">
        <button className="btn-link" type="submit">
          Desfazer
        </button>
      </form>
    </li>
  );
}
