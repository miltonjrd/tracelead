// @jsxRuntime automatic

// The same items, order and destinations as the menu Fastify draws on the screens it still serves.
const SECTIONS = [
  ['relatorio', 'Relatório', ''],
  ['atendimento', 'Atendimento', '/atendimento'],
  ['conversas', 'Conversas', '/conversas'],
  ['leituras', 'Leituras', '/leituras'],
  ['contatos', 'Contatos', '/contatos'],
  ['vendas', 'Vendas', '/vendas'],
  ['exportacoes', 'Exportações', '/exportacoes'],
  ['sistema', 'Sistema', '/sistema'],
] as const;

export type Section = (typeof SECTIONS)[number][0] | 'espera';

/** Where the number beside "Sem resposta" is asked: the open store's, or every store's. */
export const waitingFeed = (loja?: string) => `/admin/sem-resposta/estado${loja === undefined ? '' : `?loja=${encodeURIComponent(loja)}`}`;

interface Props {
  /** The store of the screen and its marked section; null on the "Sem resposta" of every store. */
  store: { id: string; section: Section } | null;
  waiting: number;
}

export function AdminMenu({ store, waiting }: Props) {
  const link = (href: string, label: string, active: boolean) => (
    <a key={href} className={`side-link${active ? ' active' : ''}`} href={href} aria-current={active ? 'page' : undefined}>
      {label}
    </a>
  );
  const onWaiting = !store || store.section === 'espera';
  return (
    <nav className="side-nav" aria-label="Admin" data-alert-feed={waitingFeed(store?.id)} data-alert-silent="">
      <a className={`side-link${onWaiting ? ' active' : ''}`} href={store ? `/admin/c/${store.id}/sem-resposta` : '/admin/sem-resposta'} aria-current={onWaiting ? 'page' : undefined}>
        Sem resposta
        <span id="alert-count" className="count alert-count" hidden={!waiting}>
          {waiting || ''}
        </span>
      </a>
      {store && SECTIONS.map(([key, label, path]) => link(`/admin/c/${store.id}${path}`, label, key === store.section))}
    </nav>
  );
}
