// @jsxRuntime automatic
'use client';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import type { ExportsDto, SystemDto } from '../../../src/services/adminSystemView.js';
import type { AttendanceDto, OptionsDto, ReadingsDto } from '../../../src/services/analysisView.js';
import type { ConversationsDto } from '../../../src/services/conversationScreens.js';
import type { ContactsDto, ReportDto, SalesDto, StoresDto, WaitingDto } from '../../../src/services/adminView.js';
import { RETRY_MS, toLogin } from '../painel/use-contacts.js';
import { AttendanceView } from './attendance-view.js';
import { ContactsView } from './contacts-view.js';
import { ConversationsView } from './conversations-view.js';
import { ExportsView } from './exports-view.js';
import { keepList } from './last-list.js';
import { AdminMenu } from './menu.js';
import { NewStoreView, type CreatedStore } from './new-store-view.js';
import { OptionsView } from './options-view.js';
import { ReadingsView } from './readings-view.js';
import { ReportView } from './report-view.js';
import { apiPath, parseRoute, TITLES, type Route } from './routes.js';
import { SalesView } from './sales-view.js';
import { ScreenSkeleton } from './skeleton.js';
import { StoresView } from './stores-view.js';
import { SystemView } from './system-view.js';
import { useWaitingCount } from './use-waiting-count.js';
import { WaitingView } from './waiting-view.js';

export interface Screen {
  route: Route;
  /** Undefined while it is being read. */
  data: unknown;
  /** The address names a store that does not exist: `data` is the list of the ones that do. */
  missing?: boolean;
}

export interface AdminProps {
  inicial: Screen;
  usuario: string;
  /** The number of leads without an answer, as the server read it. */
  espera: number;
}

/**
 * Every migrated admin screen: moving between them changes the address and reads from `/admin/api/`
 * without loading a page. The skeleton, the silent retry and dropping the older reading live only here.
 */
export function AdminApp({ inicial, usuario, espera }: AdminProps) {
  const [screen, setScreen] = useState({ ...inicial, seq: 0 });
  /** Which visit is on screen, so that nothing an older one still brings is shown. */
  const seq = useRef(0);
  const stop = useRef<() => void>(() => {});

  /** Reads the screen, again every few seconds and without a word until it arrives. */
  function read(route: Route, mine: number) {
    stop.current();
    const path = apiPath(route);
    const abort = new AbortController();
    let timer: number | undefined;
    stop.current = () => {
      abort.abort();
      window.clearTimeout(timer);
    };
    const ask = async () => {
      try {
        const res = await fetch(`/admin/api/${path}`, { cache: 'no-store', signal: abort.signal });
        if (res.status === 401) return toLogin();
        const body = await res.json();
        if (abort.signal.aborted) return;
        if (res.status === 404 && body.lojas) return setScreen({ route, seq: mine, data: body, missing: true });
        if (!res.ok) throw new Error(String(res.status));
        const only = route.tela === 'lojas' && !route.todos ? (body as StoresDto).unica : null;
        if (only !== null) return go(`/admin/c/${only}`, 'replace');
        setScreen({ route, seq: mine, data: body });
      } catch {
        if (!abort.signal.aborted) timer = window.setTimeout(ask, RETRY_MS);
      }
    };
    void ask();
  }

  /** `none` is back and forward, whose address is already in the history. */
  function go(href: string, history: 'push' | 'replace' | 'none') {
    const url = new URL(href, window.location.href);
    const route = parseRoute(url.pathname, url.searchParams);
    if (!route) return history === 'replace' ? window.location.replace(url) : window.location.assign(url);
    if (history !== 'none') {
      const same = url.href === window.location.href;
      window.history[same || history === 'replace' ? 'replaceState' : 'pushState'](null, '', url);
      window.scrollTo(0, 0);
    }
    const mine = ++seq.current;
    const reads = apiPath(route) !== null;
    setScreen({ route, seq: mine, data: reads ? undefined : null });
    if (reads) read(route, mine);
    else stop.current();
  }

  useEffect(() => {
    // `public/app.js` registers it on every Fastify screen.
    navigator.serviceWorker?.register('/sw.js').catch(() => {});
    const back = () => go(window.location.href, 'none');
    window.addEventListener('popstate', back);
    return () => {
      window.removeEventListener('popstate', back);
      stop.current();
    };
  }, []);

  // A draw becomes the address of what it drew, so that coming back or reloading reads the same sample.
  // The address of the list as it is now is what "← Conversas" goes back to.
  useEffect(() => {
    const { route, data } = screen;
    if (route.tela !== 'conversas' || !data || screen.missing) return;
    const query = new URLSearchParams(route.query);
    const drawn = query.get('acao') === 'sortear';
    if (drawn) {
      query.delete('acao');
      query.delete('pagina');
      query.set('amostra', (data as ConversationsDto).amostra ?? '');
    }
    const href = `/admin/c/${route.id}/conversas${query.size ? `?${query}` : ''}`;
    keepList(route.id, href);
    if (!drawn) return;
    window.history.replaceState(null, '', href);
    setScreen((now) => (now.seq === screen.seq ? { ...now, route: { ...route, query: query.toString() } } : now));
  }, [screen]);

  const created = screen.route.tela === 'novo' && screen.data;
  const title = screen.missing ? 'Não encontrado' : created ? 'Cliente criado' : TITLES[screen.route.tela];
  useEffect(() => {
    document.title = `${title} · TraceLead`;
  });

  // The same screens that have a menu today: the list, "Novo cliente" and the 404 have none.
  // The options of the reading note are under "Conversas" in the menu.
  const store = 'id' in screen.route && !screen.missing ? { id: screen.route.id, section: screen.route.tela === 'opcoes' ? ('conversas' as const) : screen.route.tela } : null;
  const [waiting, setWaiting] = useWaitingCount(espera, store !== null);
  // "Sem resposta" brings the number with its own list.
  const total = screen.route.tela === 'espera' ? (screen.data as WaitingDto | undefined)?.total : undefined;
  useEffect(() => {
    if (total !== undefined) setWaiting(total);
  }, [total]);

  /** A plain click on a link to a migrated screen stays on this page. */
  function click(e: MouseEvent) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest('a');
    if (!link || link.target || link.origin !== window.location.origin || !parseRoute(link.pathname, new URLSearchParams(link.search))) return;
    e.preventDefault();
    go(link.href, 'push');
  }

  /** What an action of this visit brings; ignored once another screen was chosen. */
  const update = useCallback(
    (data: unknown) => {
      if (seq.current === screen.seq) setScreen((now) => ({ ...now, data }));
    },
    [screen.seq],
  );

  /** Reads this visit again after an action, keeping what is on screen until it arrives. */
  const reread = () => {
    if (seq.current === screen.seq) read(screen.route, screen.seq);
  };

  const push = (href: string) => go(href, 'push');

  function view() {
    if (screen.data === undefined) return <ScreenSkeleton />;
    if (screen.route.tela === 'novo') return <NewStoreView data={screen.data as CreatedStore | null} update={update} />;
    if (screen.route.tela === 'espera') return <WaitingView data={screen.data as WaitingDto} reread={reread} />;
    if (!screen.missing) {
      if (screen.route.tela === 'relatorio') return <ReportView data={screen.data as ReportDto} />;
      if (screen.route.tela === 'contatos') return <ContactsView data={screen.data as ContactsDto} reread={reread} />;
      if (screen.route.tela === 'vendas') return <SalesView data={screen.data as SalesDto} update={update} />;
      if (screen.route.tela === 'exportacoes') return <ExportsView data={screen.data as ExportsDto} update={update} />;
      if (screen.route.tela === 'sistema') return <SystemView data={screen.data as SystemDto} update={update} />;
      if (screen.route.tela === 'atendimento') return <AttendanceView data={screen.data as AttendanceDto} go={push} />;
      if (screen.route.tela === 'leituras') return <ReadingsView data={screen.data as ReadingsDto} go={push} />;
      if (screen.route.tela === 'opcoes') return <OptionsView data={screen.data as OptionsDto} update={update} />;
      if (screen.route.tela === 'conversas') return <ConversationsView data={screen.data as ConversationsDto} go={push} />;
    }
    return <StoresView data={screen.data as StoresDto} update={update} />;
  }

  return (
    <div className="shell" onClick={click}>
      <aside className="sidebar">
        <a className="brand" href="/">
          <img src="/static/icon.svg" alt="" width={24} height={24} />
          TraceLead
        </a>
        {(store || screen.route.tela === 'espera') && <AdminMenu store={store} waiting={total ?? waiting} />}
        <form method="post" action="/logout" className="logout">
          <span className="muted">{usuario}</span>
          <a className="btn-link" href="/senha">
            Trocar senha
          </a>
          <button className="btn-link" type="submit">
            Sair
          </button>
        </form>
      </aside>
      <main className="container" key={screen.seq}>
        {view()}
      </main>
    </div>
  );
}
