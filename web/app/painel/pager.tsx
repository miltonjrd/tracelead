// @jsxRuntime automatic
import { PAGE_SIZE, PAGE_SIZES } from '../../../src/services/panel.js';
import { listHref, type PanelDto } from '../../../src/services/panelView.js';
import { explicitHref } from './filter-bar.js';

type Props = Pick<PanelDto, 'filtros' | 'pagina' | 'paginas' | 'porPagina' | 'totalPendentes'>;

const ICONS = {
  first: ['M7 5v14', 'm18 6-6 6 6 6'],
  prev: ['m15 18-6-6 6-6'],
  next: ['m9 18 6-6-6-6'],
  last: ['M17 5v14', 'm6 6 6 6-6 6'],
} as const;

function PagerButton({ kind, label, href }: { kind: keyof typeof ICONS; label: string; href: string | null }) {
  const icon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[kind].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
  return href ? (
    <a className="btn btn-secondary btn-icon" href={href} aria-label={label} title={label}>
      {icon}
    </a>
  ) : (
    <span className="btn btn-secondary btn-icon" aria-disabled="true" role="link" aria-label={label} title={label}>
      {icon}
    </span>
  );
}

/** Page-size picker and first / previous / next / last, as `pagination` in `src/views/panel.ts`. */
export function Pager({ filtros, pagina, paginas, porPagina, totalPendentes }: Props) {
  if (totalPendentes <= PAGE_SIZE) return null;
  const data = { ...filtros, origem: filtros.origem as never, size: porPagina };
  const to = (page: number, possible: boolean) => (possible ? explicitHref(listHref(data, page)) : null);
  return (
    <div className="pager">
      <form className="pager-size" method="get" action="/painel">
        {(['q', 'origem', 'etapa', 'de', 'ate'] as const).map((name) => (
          // Empty ones too: a submission with no filter must not look like a bare `/painel`.
          <input key={name} type="hidden" name={name} value={filtros[name]} />
        ))}
        <label htmlFor="por">Por página</label>
        <select id="por" name="por" defaultValue={porPagina} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <noscript>
          <button className="btn btn-secondary" type="submit">
            OK
          </button>
        </noscript>
      </form>
      <span className="pager-range muted">
        {`${(pagina - 1) * porPagina + 1}–${Math.min(pagina * porPagina, totalPendentes)} de ${totalPendentes}`}
      </span>
      <nav className="pager-nav" aria-label="Paginação">
        <PagerButton kind="first" label="Primeira página" href={to(1, pagina > 1)} />
        <PagerButton kind="prev" label="Página anterior" href={to(pagina - 1, pagina > 1)} />
        <span className="pager-page muted">{`${pagina} / ${paginas}`}</span>
        <PagerButton kind="next" label="Próxima página" href={to(pagina + 1, pagina < paginas)} />
        <PagerButton kind="last" label="Última página" href={to(paginas, pagina < paginas)} />
      </nav>
    </div>
  );
}
