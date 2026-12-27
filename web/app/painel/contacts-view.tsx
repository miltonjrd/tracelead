// @jsxRuntime automatic
'use client';
import { ChevronDownIcon, ChevronUpIcon } from '@radix-ui/react-icons';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { PAGE_SIZE, type SortDir, type SortField } from '../../../src/services/panel.js';
import { listHref, type PanelDto, type RowDto } from '../../../src/services/panelView.js';
import { ORIGEM_LABEL } from '../../../src/views/labels.js';
import { AlertsBlock } from '../../lib/alerts/alerts-block.js';
import { FilterBar } from './filter-bar.js';
import { FilterMemory } from './filter-memory.js';
import { NewContactsNotice } from './new-contacts-notice.js';
import { OriginDialog } from './origin-dialog.js';
import { Pager } from './pager.js';
import { ContactRow, LedgerRow } from './rows.js';
import { SaleDialog } from './sale-dialog.js';
import { ListSkeleton } from './skeleton.js';
import { Toast } from './toast.js';
import { useContacts } from './use-contacts.js';

/** The filters, the two lists and the pager, with the texts of the removed Fastify screen. */
export function ContactsView({ clientId, inicial, whatsappOff }: { clientId: number; inicial: PanelDto; whatsappOff: boolean }) {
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
  const { dados, wanted } = contacts;
  const windowOpen = sale !== null || origin !== null;
  /** What was asked, for the next tap to start from it and not from the list still being replaced. */
  const asked = wanted === null ? null : new URLSearchParams(wanted);
  const filtros = asked ? { q: asked.get('q') ?? '', origem: asked.get('origem') ?? '', etapa: asked.get('etapa') ?? '', de: asked.get('de') ?? '', ate: asked.get('ate') ?? '' } : dados.filtros;
  const porPagina = asked ? Number(asked.get('por')) || PAGE_SIZE : dados.porPagina;
  const root = useRef<HTMLDivElement>(null);

  // The fields are uncontrolled: "Limpar", a shortcut or the back button have to write in them.
  useEffect(() => {
    if (wanted === null) return;
    const params = new URLSearchParams(wanted);
    const form = root.current?.querySelector<HTMLFormElement>('form.search');
    for (const name of ['q', 'origem', 'etapa', 'de', 'ate', 'por']) {
      const field = form?.elements.namedItem(name) as HTMLInputElement | null;
      if (field) field.value = params.get(name) ?? '';
    }
  }, [wanted]);

  /** The links and GET forms of the list stay as they are for a browser without script; here they are read in place. */
  function follow(e: MouseEvent) {
    const link = (e.target as Element).closest('a');
    const href = link?.getAttribute('href');
    if (!href?.startsWith('/painel?') || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (link!.closest('.pager')) window.scrollTo(0, 0);
    contacts.show(href.slice('/painel'.length));
  }
  function submit(e: FormEvent) {
    const form = e.target as HTMLFormElement;
    if (form.getAttribute('action') !== '/painel') return;
    e.preventDefault();
    const search = `?${new URLSearchParams(new FormData(form) as unknown as Record<string, string>)}`;
    if (form.classList.contains('pager-size')) window.scrollTo(0, 0);
    contacts.show(search);
  }
  return (
    <div ref={root} onClick={follow} onSubmit={submit}>
      <FilterBar {...dados} filtros={filtros} porPagina={porPagina} mostrados={dados.filtros} />
      <Toast aviso={contacts.aviso} busy={contacts.busy} onUndo={(id) => contacts.act(id, 'reabrir')} />
      <AlertsBlock />
      {wanted === null && <NewContactsNotice {...dados} onShow={contacts.showFirstPage} />}
      {/* An open window lives in its row: the rows stay until it closes. */}
      {wanted !== null && !windowOpen ? <ListSkeleton /> : <Lists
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
      />}
      <FilterMemory clientId={clientId} filtros={dados.filtros} porPagina={dados.porPagina} />
    </div>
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
  const { pendentes, marcados, etapas, totalMarcados, tituloMarcados } = dados;
  return (
    <div id="painel-lista">
      <h2 className="section-title">
        Contatos <span className="count">{dados.totalPendentes}</span>
      </h2>
      {pendentes.length ? (
        <>
          <table className="contacts">
            <thead>
              <tr>
                <SortHeader dados={dados} campo="contato" label="Contato" />
                <SortHeader dados={dados} campo="origem" label="Origem" />
                {etapas.length > 0 && <SortHeader dados={dados} campo="etapa" label="Etapa" />}
                <SortHeader dados={dados} campo="data" label="Data de contato" />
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

/**
 * A column title that orders the list: a link, read in place like the others. A second tap inverts the
 * order, and the list goes back to its first page.
 */
function SortHeader({ dados, campo, label }: { dados: PanelDto; campo: SortField; label: string }) {
  // With nothing chosen the list is the newest first.
  const current = dados.sort ?? { ordem: 'data', dir: 'desc' };
  const active = current.ordem === campo;
  const dir: SortDir = active ? (current.dir === 'asc' ? 'desc' : 'asc') : campo === 'data' ? 'desc' : 'asc';
  const { q, origem, etapa, de, ate } = dados.filtros;
  const href = listHref({ q, origem: origem as never, etapa, de, ate, size: dados.porPagina, sort: { ordem: campo, dir } }, 1);
  const Icon = active && current.dir === 'asc' ? ChevronUpIcon : ChevronDownIcon;
  return (
    <th scope="col" aria-sort={active ? (current.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <a className="inline-flex items-center gap-1 whitespace-nowrap no-underline text-inherit!" href={href}>
        {label}
        <Icon className={active ? 'text-(--text)' : 'opacity-35'} aria-hidden />
      </a>
    </th>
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
