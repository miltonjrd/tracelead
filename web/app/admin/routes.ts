// The addresses of the admin screens Next already serves. Anything else under /admin is a normal link,
// answered by Fastify with a full load.

export type Route =
  | { tela: 'lojas'; todos: boolean }
  | { tela: 'novo' }
  | { tela: 'relatorio'; id: string; semana: string | null }
  | { tela: 'contatos'; id: string; filtro: string | null }
  | { tela: 'vendas'; id: string }
  | { tela: 'exportacoes'; id: string }
  | { tela: 'sistema'; id: string }
  | { tela: 'espera' };

export function parseRoute(pathname: string, search: URLSearchParams): Route | null {
  if (pathname === '/admin') return { tela: 'lojas', todos: !!search.get('todos') };
  if (pathname === '/admin/novo') return { tela: 'novo' };
  if (pathname === '/admin/sem-resposta') return { tela: 'espera' };
  const store = /^\/admin\/c\/([^/]+)(\/contatos|\/vendas|\/exportacoes|\/sistema)?$/.exec(pathname);
  if (!store) return null;
  const id = store[1]!;
  if (store[2] === '/vendas') return { tela: 'vendas', id };
  if (store[2] === '/exportacoes') return { tela: 'exportacoes', id };
  if (store[2] === '/sistema') return { tela: 'sistema', id };
  if (store[2]) return { tela: 'contatos', id, filtro: search.get('filtro') };
  return { tela: 'relatorio', id, semana: search.get('semana') };
}

/** What `/admin/api/` is asked for the screen; null for a screen that reads nothing. */
export function apiPath(route: Route): string | null {
  if (route.tela === 'novo') return null;
  if (route.tela === 'lojas') return 'lojas';
  if (route.tela === 'espera') return 'sem-resposta';
  if (route.tela === 'vendas' || route.tela === 'exportacoes' || route.tela === 'sistema') return `lojas/${encodeURIComponent(route.id)}/${route.tela}`;
  const [name, key, value] = route.tela === 'relatorio' ? ['relatorio', 'semana', route.semana] : ['contatos', 'filtro', route.filtro];
  const query = value === null ? '' : `?${new URLSearchParams({ [key!]: value! })}`;
  return `lojas/${encodeURIComponent(route.id)}/${name}${query}`;
}

export const TITLES: Record<Route['tela'], string> = { lojas: 'Clientes', novo: 'Novo cliente', relatorio: 'Relatório', contatos: 'Contatos', vendas: 'Vendas', exportacoes: 'Exportações', sistema: 'Sistema', espera: 'Sem resposta' };
