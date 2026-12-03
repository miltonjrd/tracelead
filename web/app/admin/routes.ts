// The addresses of the admin screens Next already serves. Anything else under /admin is a normal link,
// answered by Fastify with a full load.

export type Route = { tela: 'lojas'; todos: boolean };

export function parseRoute(pathname: string, search: URLSearchParams): Route | null {
  if (pathname === '/admin') return { tela: 'lojas', todos: !!search.get('todos') };
  return null;
}

/** What `/admin/api/` is asked for the screen; null for a screen that reads nothing. */
export function apiPath(route: Route): string | null {
  return 'lojas';
}

export const TITLES: Record<Route['tela'], string> = { lojas: 'Clientes' };
