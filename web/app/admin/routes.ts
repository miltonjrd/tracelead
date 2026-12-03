// The addresses of the admin screens Next already serves. Anything else under /admin is a normal link,
// answered by Fastify with a full load.

export type Route = { tela: 'lojas'; todos: boolean } | { tela: 'novo' } | { tela: 'relatorio'; id: string; semana: string | null };

export function parseRoute(pathname: string, search: URLSearchParams): Route | null {
  if (pathname === '/admin') return { tela: 'lojas', todos: !!search.get('todos') };
  if (pathname === '/admin/novo') return { tela: 'novo' };
  const store = /^\/admin\/c\/([^/]+)$/.exec(pathname);
  if (store) return { tela: 'relatorio', id: store[1]!, semana: search.get('semana') };
  return null;
}

/** What `/admin/api/` is asked for the screen; null for a screen that reads nothing. */
export function apiPath(route: Route): string | null {
  if (route.tela === 'novo') return null;
  if (route.tela === 'lojas') return 'lojas';
  const query = route.semana === null ? '' : `?${new URLSearchParams({ semana: route.semana })}`;
  return `lojas/${encodeURIComponent(route.id)}/relatorio${query}`;
}

export const TITLES: Record<Route['tela'], string> = { lojas: 'Clientes', novo: 'Novo cliente', relatorio: 'Relatório' };
