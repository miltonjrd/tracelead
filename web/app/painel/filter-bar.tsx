// @jsxRuntime automatic
import { useState } from 'react';
import { PAGE_SIZE } from '../../../src/services/panel.js';
import { listHref, type PanelDto } from '../../../src/services/panelView.js';
import { ORIGEM_LABEL } from '../../../src/views/labels.js';
import { Select } from '../../lib/select.js';

type Props = Pick<PanelDto, 'filtros' | 'etapas' | 'atalhos' | 'porPagina' | 'sort'> & {
  /** The filters of the list on screen, when they are not yet the ones asked. */
  mostrados?: PanelDto['filtros'];
};

/**
 * `/painel` with no parameter reopens the remembered filters, so an address that means "no filter"
 * carries an empty search.
 */
export const explicitHref = (href: string) => (href === '/painel' ? '/painel?q=' : href);

const submit = (_: string, field: HTMLInputElement) => field.form?.requestSubmit();

const FORM = 'filtro-contatos';

/**
 * Search, filters and period shortcuts: a GET form and links. Choosing in the lists and opening the
 * custom period need JavaScript.
 */
export function FilterBar({ filtros, etapas, atalhos, porPagina, sort, mostrados = filtros }: Props) {
  // The store's today, the latest date a period may take: the end of the shortcuts that run up to it.
  const today = atalhos.map((a) => a.ate).sort().at(-1);
  const filtered = !!(filtros.q || filtros.origem || filtros.etapa || filtros.de || filtros.ate);
  const link = (de: string, ate: string) =>
    explicitHref(listHref({ q: filtros.q, origem: filtros.origem as never, etapa: filtros.etapa, de, ate, size: porPagina, sort }, 1));
  const shortcut = atalhos.find((a) => mostrados.de === a.de && mostrados.ate === a.ate);
  const [picked, setPicked] = useState(false);
  // A period that no shortcut covers is a custom one, so its dates are on screen.
  const custom = picked || !shortcut;
  return (
    <>
      <form id={FORM} className="search" method="get" action="/painel" role="search">
        {/* The search has its own line, apart from the filters; it is the same form. */}
        <div className="mb-2 flex w-full gap-2">
          <label className="sr-only" htmlFor="busca">
            Pesquisar contatos
          </label>
          <input id="busca" className="min-h-10!" type="search" name="q" defaultValue={filtros.q} placeholder="Pesquisar por nome ou telefone" autoComplete="off" />
          <button className="btn btn-secondary btn-icon min-h-10! w-10!" type="submit" aria-label="Pesquisar" title="Pesquisar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </button>
        </div>
        <label className="sr-only" htmlFor="filtro-origem">
          Filtrar por origem
        </label>
        <Select
          id="filtro-origem"
          name="origem"
          className="min-h-10! max-w-44"
          defaultValue={filtros.origem}
          onChange={submit}
          options={[{ value: '', label: 'Todas as origens' }, ...Object.entries(ORIGEM_LABEL).map(([value, label]) => ({ value, label }))]}
        />
        {etapas.length > 0 ? (
          <>
            <label className="sr-only" htmlFor="filtro-etapa">
              Filtrar por etapa
            </label>
            <Select
              id="filtro-etapa"
              name="etapa"
              className="min-h-10! max-w-44 max-sm:max-w-full"
              defaultValue={filtros.etapa}
              onChange={submit}
              options={[{ value: '', label: 'Todas as etapas' }, { value: 'sem', label: 'Sem etapa' }, ...etapas.map((st) => ({ value: st.id, label: st.nome }))]}
            />
          </>
        ) : (
          <input type="hidden" name="etapa" value="" />
        )}
        <input type="hidden" name="por" value={porPagina === PAGE_SIZE ? '' : porPagina} />
        {/* With the dates closed, the search and the lists still keep the period of the shortcut. */}
        {!custom && (
          <>
            <input type="hidden" name="de" defaultValue={filtros.de} />
            <input type="hidden" name="ate" defaultValue={filtros.ate} />
          </>
        )}
        {sort && (
          <>
            <input type="hidden" name="ordem" value={sort.ordem} />
            <input type="hidden" name="dir" value={sort.dir} />
          </>
        )}
        {filtered && (
          <a className="btn btn-secondary min-h-10!" href="/painel?q=" onClick={() => setPicked(false)}>
            Limpar
          </a>
        )}
      </form>
      <nav className="period-shortcuts" aria-label="Período">
        {atalhos.map((a) => {
          const active = !custom && a === shortcut;
          return (
            <a key={a.label} className={`period-link${active ? ' active' : ''}`} href={link(a.de, a.ate)} aria-current={active ? 'true' : undefined} onClick={() => setPicked(false)}>
              {a.label}
            </a>
          );
        })}
        <button type="button" className={`period-link${custom ? ' active' : ''} border-none cursor-pointer`} aria-pressed={custom} onClick={() => setPicked(true)}>
          Personalizado
        </button>
      </nav>
      {custom && (
        <div className="search-period period-custom">
          <label htmlFor="de">De</label>
          <input id="de" form={FORM} className="min-h-10!" type="date" name="de" defaultValue={filtros.de} max={today} />
          <label htmlFor="ate">até</label>
          <input id="ate" form={FORM} className="min-h-10!" type="date" name="ate" defaultValue={filtros.ate} max={today} />
          <button className="btn btn-secondary min-h-10!" type="submit" form={FORM}>
            Ver
          </button>
        </div>
      )}
    </>
  );
}
