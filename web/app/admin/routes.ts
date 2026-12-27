// The addresses of the admin screens Next already serves. Anything else under /admin is a normal link,
// answered by Fastify with a full load.

export type Route =
  | { tela: 'novo' }
  | { tela: 'relatorio'; id: string; semana: string | null }
  | { tela: 'contatos'; id: string; filtro: string | null }
  | { tela: 'vendas'; id: string }
  | { tela: 'exportacoes'; id: string }
  | { tela: 'sistema'; id: string }
  /** `query` is the period of the address, as `atalho` or `de` and `ate`. */
  | { tela: 'atendimento'; id: string; query: string }
  | { tela: 'leituras'; id: string; query: string }
  | { tela: 'opcoes'; id: string }
  /** `query` is the filters and page of the address, the drawn sample or the draw asked for. */
  | { tela: 'conversas'; id: string; query: string }
  | { tela: 'conversa'; id: string; conversa: string; pagina: string | null }
  /** Without `id`, the leads of every store. */
  | { tela: 'espera'; id?: string };

/** The parameters of the address a screen reads, in the order given. */
const pick = (search: URLSearchParams, keys: string[]) => new URLSearchParams(keys.flatMap((k) => (search.has(k) ? [[k, search.get(k)!]] : []))).toString();

export function parseRoute(pathname: string, search: URLSearchParams): Route | null {
  if (pathname === '/admin/novo') return { tela: 'novo' };
  if (pathname === '/admin/sem-resposta') return { tela: 'espera' };
  const waiting = /^\/admin\/c\/([^/]+)\/sem-resposta$/.exec(pathname);
  if (waiting) return { tela: 'espera', id: waiting[1]! };
  const talk = /^\/admin\/c\/([^/]+)\/conversas\/([^/]+)$/.exec(pathname);
  if (talk) return { tela: 'conversa', id: talk[1]!, conversa: talk[2]!, pagina: search.get('pagina') };
  const store = /^\/admin\/c\/([^/]+)(\/contatos|\/vendas|\/exportacoes|\/sistema|\/atendimento|\/leituras|\/leituras\/opcoes|\/conversas)?$/.exec(pathname);
  if (!store) return null;
  const id = store[1]!;
  if (store[2] === '/vendas') return { tela: 'vendas', id };
  if (store[2] === '/exportacoes') return { tela: 'exportacoes', id };
  if (store[2] === '/sistema') return { tela: 'sistema', id };
  if (store[2] === '/leituras/opcoes') return { tela: 'opcoes', id };
  if (store[2] === '/conversas') return { tela: 'conversas', id, query: pick(search, ['q', 'de', 'ate', 'origem', 'resultado', 'situacao', 'ficha', 'n', 'pagina', 'acao', 'amostra', 'ordem', 'dir']) };
  if (store[2] === '/atendimento' || store[2] === '/leituras') {
    const query = pick(search, ['atalho', 'de', 'ate']);
    return store[2] === '/atendimento' ? { tela: 'atendimento', id, query } : { tela: 'leituras', id, query };
  }
  if (store[2]) return { tela: 'contatos', id, filtro: search.get('filtro') };
  return { tela: 'relatorio', id, semana: search.get('semana') };
}

/** What `/admin/api/` is asked for the screen; null for a screen that reads nothing. */
export function apiPath(route: Route): string | null {
  if (route.tela === 'novo') return null;
  if (route.tela === 'espera') return route.id === undefined ? 'sem-resposta' : `lojas/${encodeURIComponent(route.id)}/sem-resposta`;
  if (route.tela === 'vendas' || route.tela === 'exportacoes' || route.tela === 'sistema') return `lojas/${encodeURIComponent(route.id)}/${route.tela}`;
  if (route.tela === 'atendimento' || route.tela === 'leituras' || route.tela === 'conversas') return `lojas/${encodeURIComponent(route.id)}/${route.tela}${route.query && `?${route.query}`}`;
  if (route.tela === 'opcoes') return `lojas/${encodeURIComponent(route.id)}/leituras/opcoes`;
  if (route.tela === 'conversa') return `lojas/${encodeURIComponent(route.id)}/conversas/${encodeURIComponent(route.conversa)}${route.pagina === null ? '' : `?${new URLSearchParams({ pagina: route.pagina })}`}`;
  const [name, key, value] = route.tela === 'relatorio' ? ['relatorio', 'semana', route.semana] : ['contatos', 'filtro', route.filtro];
  const query = value === null ? '' : `?${new URLSearchParams({ [key!]: value! })}`;
  return `lojas/${encodeURIComponent(route.id)}/${name}${query}`;
}

export const TITLES: Record<Route['tela'], string> = { novo: 'Novo cliente', relatorio: 'Relatório', contatos: 'Contatos', vendas: 'Vendas', exportacoes: 'Exportações', sistema: 'Sistema', atendimento: 'Atendimento', leituras: 'Leituras', opcoes: 'Opções da ficha', conversas: 'Conversas', conversa: 'Conversa', espera: 'Sem resposta' };
