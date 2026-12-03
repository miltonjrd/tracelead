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

export type Section = (typeof SECTIONS)[number][0];

interface Props {
  /** The store of the screen and its marked section; null on "Sem resposta", which belongs to no store. */
  store: { id: string; section: Section } | null;
  waiting: number;
}

export function AdminMenu({ store, waiting }: Props) {
  const link = (href: string, label: string, active: boolean) => (
    <a key={href} className={`side-link${active ? ' active' : ''}`} href={href} aria-current={active ? 'page' : undefined}>
      {label}
    </a>
  );
  return (
    <nav className="side-nav" aria-label="Admin" data-alert-feed="/admin/sem-resposta/estado" data-alert-silent="">
      {link('/admin?todos=1', 'Clientes', false)}
      <a className={`side-link${store ? '' : ' active'}`} href="/admin/sem-resposta" aria-current={store ? undefined : 'page'}>
        Sem resposta
        <span id="alert-count" className="count alert-count" hidden={!waiting}>
          {waiting || ''}
        </span>
      </a>
      {store && SECTIONS.map(([key, label, path]) => link(`/admin/c/${store.id}${path}`, label, key === store.section))}
    </nav>
  );
}
