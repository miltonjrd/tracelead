// @jsxRuntime automatic
'use client';
import { useRef, useState, type ReactNode } from 'react';
import type { PanelDto, RowDto } from '../../../src/services/panelView.js';
import { ORIGEM_LABEL } from '../../../src/views/labels.js';
import { AlertsBlock } from '../../lib/alerts/alerts-block.js';
import { FilterBar } from './filter-bar.js';
import { NewContactsNotice } from './new-contacts-notice.js';
import { OriginDialog } from './origin-dialog.js';
import { Pager } from './pager.js';
import { ContactRow, LedgerRow } from './rows.js';
import { SaleDialog } from './sale-dialog.js';
import { Toast } from './toast.js';
import { useContacts } from './use-contacts.js';

/** The filters, the two lists and the pager, with the texts of the removed Fastify screen. */
export function ContactsView({ inicial, whatsappOff }: { inicial: PanelDto; whatsappOff: boolean }) {
  const contacts = useContacts(inicial);
  /** The contact of the open sale window, as it was when the window opened. */
  const [sale, setSale] = useState<RowDto | null>(null);
  /** The same for the origin window. */
  const [origin, setOrigin] = useState<RowDto | null>(null);
  /** The contact of whichever window is open now; an answer may arrive after its window is gone. */
  const open = useRef<RowDto | null>(null);
  const openWindow = (set: (row: RowDto) => void) => (row: RowDto) => {
    contacts.hold();
    open.current = row;
    set(row);
  };
  const closeWindow = () => {
    open.current = null;
    setSale(null);
    setOrigin(null);
    contacts.release();
  };
  /** An action sent from a window: it shows the error while open, and a late answer closes no other one. */
  const fromWindow = (row: RowDto, acao: 'venda' | 'origem', body: Record<string, unknown>) =>
    contacts.act(row.id, acao, body, {
      quiet: () => open.current === row,
      done: () => void (open.current === row && closeWindow()),
    });
  return (
    <>
      <FilterBar {...contacts.dados} />
      <Toast aviso={contacts.aviso} busy={contacts.busy} onUndo={(id) => contacts.act(id, 'reabrir')} />
      <AlertsBlock />
      <NewContactsNotice {...contacts.dados} onShow={contacts.showFirstPage} />
      <Lists
        contacts={contacts}
        whatsappOff={whatsappOff}
        onSell={openWindow(setSale)}
        onOrigin={openWindow(setOrigin)}
        originWindow={(id) =>
          origin?.id === id && (
            <OriginDialog
              row={origin}
              busy={contacts.busy.has(origin.id)}
              onChoose={(origem) => fromWindow(origin, 'origem', { origem })}
              onClose={closeWindow}
            />
          )
        }
        saleWindow={(id) =>
          sale?.id === id && (
            <SaleDialog
              row={sale}
              busy={contacts.busy.has(sale.id)}
              onConfirm={(valor) => fromWindow(sale, 'venda', { valor })}
              onClose={closeWindow}
            />
          )
        }
      />
    </>
  );
}

function Lists({
  contacts: { dados, busy, errors, moved, act },
  whatsappOff,
  onSell,
  saleWindow,
  onOrigin,
  originWindow,
}: {
  onSell: (row: RowDto) => void;
  saleWindow: (id: number) => ReactNode;
  onOrigin: (row: RowDto) => void;
  originWindow: (id: number) => ReactNode;
  contacts: ReturnType<typeof useContacts>;
  /** True when the store connects by Baileys and the worker said it is not connected. */
  whatsappOff: boolean;
}) {
  const { pendentes, marcados, etapas, totalMarcados, tituloMarcados, periodo, periodoRotulo } = dados;
  return (
    <div id="painel-lista">
      <h2 className="section-title">
        Contatos <span className="count">{dados.totalPendentes}</span>
      </h2>
      {periodo && (
        <p className="muted small">
          {`Contatos ${periodoRotulo}, pela data do primeiro contato. `}
          <a className="btn-link" href="/painel?q=">
            Voltar para hoje
          </a>
        </p>
      )}
      {pendentes.length ? (
        <>
          <table className="contacts">
            <thead>
              <tr>
                <th scope="col">Contato</th>
                <th scope="col">Origem</th>
                {etapas.length > 0 && <th scope="col">Etapa</th>}
                <th scope="col">Data de contato</th>
                <th scope="col">
                  <span className="sr-only">Ação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pendentes.map((row) => (
                <ContactRow
                  key={row.id}
                  row={row}
                  etapas={etapas}
                  busy={busy.has(row.id)}
                  error={errors[row.id]}
                  moved={moved === row.id}
                  onSell={() => onSell(row)}
                  saleWindow={saleWindow(row.id)}
                  onOrigin={() => onOrigin(row)}
                  originWindow={originWindow(row.id)}
                  onNotBought={() => act(row.id, 'nao-comprou')}
                  onStage={(etapa) => act(row.id, 'etapa', { etapa })}
                />
              ))}
            </tbody>
          </table>
          <Pager {...dados} />
        </>
      ) : (
        <p className="empty">{emptyText(dados, whatsappOff)}</p>
      )}
      {marcados.length > 0 && (
        <>
          <h2 className="section-title">
            {tituloMarcados} <span className="count">{marcados.length}</span>
          </h2>
          <ol className="ledger">
            {marcados.map((row) => (
              <LedgerRow key={row.id} row={row} etapas={etapas} busy={busy.has(row.id)} error={errors[row.id]} moved={moved === row.id} onUndo={() => act(row.id, 'reabrir')} />
            ))}
            {totalMarcados && (
              <li className="ledger-total">
                <span>{totalMarcados.texto}</span>
                <strong className="num">{totalMarcados.valor}</strong>
              </li>
            )}
          </ol>
        </>
      )}
    </div>
  );
}

/** Why the open list is empty, in the order the Fastify screen used. */
function emptyText({ filtros, etapas, marcados, tituloMarcados, periodoRotulo, periodo, semContatoAinda }: PanelDto, whatsappOff: boolean): string {
  if (filtros.q || filtros.origem || filtros.etapa || periodo) {
    const etapa = filtros.etapa === 'sem' ? 'Sem etapa' : etapas.find((st) => String(st.id) === filtros.etapa)?.nome;
    const criteria = [
      filtros.q && ` para “${filtros.q}”`,
      filtros.origem && ` com origem ${ORIGEM_LABEL[filtros.origem as keyof typeof ORIGEM_LABEL]}`,
      etapa && ` na etapa “${etapa}”`,
      periodoRotulo && ` ${periodoRotulo}`,
    ]
      .filter(Boolean)
      .join('');
    // The same search runs over the marked list; say where the match is instead of "nothing found".
    return marcados.length ? `Nenhum contato em aberto${criteria}. O resultado está em “${tituloMarcados}”.` : `Nenhum contato encontrado${criteria}.`;
  }
  if (whatsappOff) return 'Conecte o WhatsApp para começar. Os contatos só chegam depois da conexão.';
  if (semContatoAinda) return 'Nenhum contato ainda. Quando alguém clicar no anúncio e chamar no WhatsApp, ele aparece aqui. Marcar Vendeu ou Não comprou é o que devolve as vendas ao Google Ads.';
  return 'Tudo marcado. Novos contatos do WhatsApp aparecem aqui.';
}
