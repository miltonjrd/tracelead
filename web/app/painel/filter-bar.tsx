// @jsxRuntime automatic
import type { ChangeEvent } from 'react';
import { PAGE_SIZE } from '../../../src/services/panel.js';
import { listHref, type PanelDto } from '../../../src/services/panelView.js';
import { ORIGEM_LABEL } from '../../../src/views/labels.js';

type Props = Pick<PanelDto, 'filtros' | 'etapas' | 'atalhos' | 'porPagina'> & {
  /** The filters of the list on screen, when they are not yet the ones asked. */
  mostrados?: PanelDto['filtros'];
};

/**
 * `/painel` with no parameter reopens the remembered filters, so an address that means "no filter"
 * carries an empty search.
 */
export const explicitHref = (href: string) => (href === '/painel' ? '/painel?q=' : href);

const submit = (e: ChangeEvent<HTMLSelectElement>) => e.currentTarget.form?.requestSubmit();

/** Search, filters and period shortcuts: a plain GET form and links, which work without JavaScript. */
export function FilterBar({ filtros, etapas, atalhos, porPagina, mostrados = filtros }: Props) {
  // The store's today, the latest date a period may take: the end of the shortcuts that run up to it.
  const today = atalhos.map((a) => a.ate).sort().at(-1);
  const filtered = !!(filtros.q || filtros.origem || filtros.etapa || filtros.de || filtros.ate);
  const link = (de: string, ate: string) =>
    explicitHref(listHref({ q: filtros.q, origem: filtros.origem as never, etapa: filtros.etapa, de, ate, size: porPagina }, 1));
  return (
    <>
      <form className="search" method="get" action="/painel" role="search">
        <label className="sr-only" htmlFor="busca">
          Pesquisar contatos
        </label>
        <input id="busca" type="search" name="q" defaultValue={filtros.q} placeholder="Pesquisar por nome ou telefone" autoComplete="off" />
        <label className="sr-only" htmlFor="filtro-origem">
          Filtrar por origem
        </label>
        <select id="filtro-origem" name="origem" defaultValue={filtros.origem} onChange={submit}>
          <option value="">Todas as origens</option>
          {Object.entries(ORIGEM_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {etapas.length > 0 ? (
          <>
            <label className="sr-only" htmlFor="filtro-etapa">
              Filtrar por etapa
            </label>
            <select id="filtro-etapa" name="etapa" defaultValue={filtros.etapa} onChange={submit}>
              <option value="">Todas as etapas</option>
              <option value="sem">Sem etapa</option>
              {etapas.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.nome}
                </option>
              ))}
            </select>
          </>
        ) : (
          <input type="hidden" name="etapa" value="" />
        )}
        <button className="btn btn-secondary btn-icon" type="submit" aria-label="Pesquisar" title="Pesquisar">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </button>
        <input type="hidden" name="por" value={porPagina === PAGE_SIZE ? '' : porPagina} />
        {filtered && (
          <a className="btn-link" href="/painel?q=">
            Limpar
          </a>
        )}
        <div className="search-period">
          <label htmlFor="de">De</label>
          <input id="de" type="date" name="de" defaultValue={filtros.de} max={today} />
          <label htmlFor="ate">até</label>
          <input id="ate" type="date" name="ate" defaultValue={filtros.ate} max={today} />
        </div>
      </form>
      <nav className="period-shortcuts" aria-label="Período">
        {atalhos.map((a) => {
          const active = mostrados.de === a.de && mostrados.ate === a.ate;
          return (
            <a key={a.label} className={`period-link${active ? ' active' : ''}`} href={link(a.de, a.ate)} aria-current={active ? 'true' : undefined}>
              {a.label}
            </a>
          );
        })}
      </nav>
    </>
  );
}
