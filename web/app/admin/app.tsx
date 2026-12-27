// @jsxRuntime automatic
'use client';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import type { ExportsDto, SystemDto } from '../../../src/services/adminSystemView.js';
import type { AttendanceDto, OptionsDto, ReadingsDto } from '../../../src/services/analysisView.js';
import type { ConversationDto } from '../../../src/services/conversationContent.js';
import type { ConversationsDto } from '../../../src/services/conversationScreens.js';
import type { ContactsDto, ReportDto, SalesDto, StoresDto, WaitingDto } from '../../../src/services/adminView.js';
import { TopHeader } from '../../lib/top-header.js';
import { RETRY_MS, toLogin } from '../painel/use-contacts.js';
import { AttendanceView } from './attendance-view.js';
import { ContactsView } from './contacts-view.js';
import { ConversationMissing, ConversationView } from './conversation-view.js';
import { ConversationsView } from './conversations-view.js';
import { ExportsView } from './exports-view.js';
import { keepList } from './last-list.js';
import { AdminMenu, waitingFeed } from './menu.js';
import { NewStoreView, type CreatedStore } from './new-store-view.js';
import { OptionsView } from './options-view.js';
import { ReadingsView } from './readings-view.js';
import { ReportView } from './report-view.js';
import { apiPath, parseRoute, TITLES, type Route } from './routes.js';
import { SalesView } from './sales-view.js';
import { ScreenSkeleton } from './skeleton.js';
import { StorePicker } from './store-picker.js';
import { SystemView } from './system-view.js';
import { mayLeave, setUnsaved } from './unsaved.js';
import { useWaitingCount } from './use-waiting-count.js';
import { WaitingView } from './waiting-view.js';

export interface Screen {
  route: Route;
  /** Undefined while it is being read. */
  data: unknown;
  /** The address names a store or a conversation that does not exist. */
  missing?: boolean;
  /** Another page of the same conversation is being read: what is on screen stays. */
  pending?: boolean;
  /** What an action of the screen before left to be said on this one. */
  aviso?: string;
}

const sameConversation = (screen: Screen, to: Route) =>
  to.tela === 'conversa' && screen.route.tela === 'conversa' && !screen.missing && screen.route.id === to.id && screen.route.conversa === to.conversa;

/** Another filter, order or page of the list of conversations: its form stays and only the results wait. */
const sameList = (screen: Screen, to: Route) =>
  to.tela === 'conversas' && screen.route.tela === 'conversas' && !screen.missing && screen.data !== undefined && screen.route.id === to.id;

export interface AdminProps {
  inicial: Screen;
  usuario: string;
  /** Every store, for the choice under the logo. */
  lojas: StoresDto['lojas'];
  /** Today, until the header reads the day of the open store. */
  hoje: string;
  /** The number of leads without an answer, as the server read it. */
  espera: number;
}

/**
 * Every migrated admin screen: moving between them changes the address and reads from `/admin/api/`
 * without loading a page. The skeleton, the silent retry and dropping the older reading live only here.
 */
export function AdminApp({ inicial, usuario, hoje, espera, lojas: first }: AdminProps) {
  const [lojas, setLojas] = useState(first);
  // The server brings null for a conversation it could not read yet: the same wait as any reading.
  const unread = inicial.data === null && apiPath(inicial.route) !== null;
  const [screen, setScreen] = useState<Screen & { seq: number }>({ ...inicial, data: unread ? undefined : inicial.data, seq: 0 });
  /** The screen as it is now, for what runs outside a render. */
  const shown = useRef(screen);
  shown.current = screen;
  /** Which visit is on screen, so that nothing an older one still brings is shown. */
  const seq = useRef(0);
  const stop = useRef<() => void>(() => {});
  /** True while a reading was asked and has not arrived. */
  const reading = useRef(false);
  /** The place of this visit in the history, to undo a back or forward that was not confirmed. */
  const place = useRef<number>(typeof window === 'undefined' ? 0 : (window.history.state?.tlIdx ?? 0));
  const undoing = useRef(false);

  /** Reads the screen, again every few seconds and without a word until it arrives. */
  function read(route: Route, mine: number) {
    stop.current();
    const path = apiPath(route);
    const abort = new AbortController();
    let timer: number | undefined;
    reading.current = true;
    stop.current = () => {
      reading.current = false;
      abort.abort();
      window.clearTimeout(timer);
    };
    const ask = async () => {
      try {
        const res = await fetch(`/admin/api/${path}`, { cache: 'no-store', signal: abort.signal });
        if (res.status === 401) {
          setUnsaved(false);
          return toLogin();
        }
        const body = await res.json();
        if (abort.signal.aborted) return;
        if (res.status === 404 && (body.lojas || route.tela === 'conversa')) {
          reading.current = false;
          return setScreen({ route, seq: mine, data: body, missing: true });
        }
        if (!res.ok) throw new Error(String(res.status));
        reading.current = false;
        setScreen((now) => ({ route, seq: mine, data: body, aviso: now.seq === mine ? now.aviso : undefined }));
      } catch {
        if (!abort.signal.aborted) timer = window.setTimeout(ask, RETRY_MS);
      }
    };
    void ask();
  }

  /** `none` is back and forward, whose address is already in the history. */
  function go(href: string, history: 'push' | 'replace' | 'none', aviso?: string) {
    const url = new URL(href, window.location.href);
    const route = parseRoute(url.pathname, url.searchParams);
    if (!route) return history === 'replace' ? window.location.replace(url) : window.location.assign(url);
    // Another page of messages keeps the note; anything else leaves it.
    if (history === 'push' && !sameConversation(shown.current, route) && !mayLeave()) return;
    if (history !== 'none') {
      const same = url.href === window.location.href;
      const replace = same || history === 'replace';
      if (!replace) place.current += 1;
      window.history[replace ? 'replaceState' : 'pushState']({ tlIdx: place.current }, '', url);
      window.scrollTo(0, 0);
    }
    // Another page of messages is the same visit: the note and what was typed in it stay.
    if (sameConversation(shown.current, route) || sameList(shown.current, route)) {
      setScreen((now) => ({ ...now, route, pending: now.data !== undefined }));
      return read(route, seq.current);
    }
    const mine = ++seq.current;
    const reads = apiPath(route) !== null;
    setScreen({ route, seq: mine, data: reads ? undefined : null, aviso });
    if (reads) read(route, mine);
    else stop.current();
  }

  useEffect(() => {
    // `public/app.js` registers it on every Fastify screen.
    navigator.serviceWorker?.register('/sw.js').catch(() => {});
    window.history.replaceState({ ...window.history.state, tlIdx: place.current }, '');
    // Back and forward cannot be refused, only undone. Read before Next's own listener, which is
    // kept from seeing a move that is being undone.
    const back = (e: PopStateEvent) => {
      const to: number = window.history.state?.tlIdx ?? 0;
      if (undoing.current) {
        undoing.current = false;
        return e.stopImmediatePropagation();
      }
      const url = new URL(window.location.href);
      const route = parseRoute(url.pathname, url.searchParams);
      if (!(route && sameConversation(shown.current, route)) && !mayLeave()) {
        e.stopImmediatePropagation();
        undoing.current = true;
        return window.history.go(place.current - to || 1);
      }
      place.current = to;
      go(window.location.href, 'none');
    };
    window.addEventListener('popstate', back, true);
    if (unread) read(inicial.route, 0);
    return () => {
      window.removeEventListener('popstate', back, true);
      stop.current();
    };
  }, []);

  // A draw becomes the address of what it drew, so that coming back or reloading reads the same sample.
  // The address of the list as it is now is what "← Conversas" goes back to.
  useEffect(() => {
    const { route, data } = screen;
    if (route.tela !== 'conversas' || !data || screen.missing || screen.pending) return;
    const asked = new URLSearchParams(route.query);
    const drawn = asked.get('acao') === 'sortear';
    // A draw drops the action and the page, and keeps the ids it brought.
    const query = drawn ? new URLSearchParams([...[...asked].filter(([name]) => name !== 'acao' && name !== 'pagina' && name !== 'amostra'), ['amostra', (data as ConversationsDto).amostra ?? '']]) : asked;
    const href = `/admin/c/${route.id}/conversas${query.size ? `?${query}` : ''}`;
    keepList(route.id, href);
    if (!drawn) return;
    window.history.replaceState({ tlIdx: place.current }, '', href);
    setScreen((now) => (now.seq === screen.seq ? { ...now, route: { ...route, query: query.toString() } } : now));
  }, [screen]);

  const created = screen.route.tela === 'novo' && (screen.data as CreatedStore | null | undefined);
  // A store just created, or the list an answer brought, is what the choice under the logo offers.
  useEffect(() => {
    if (created) setLojas((now) => (now.some((l) => l.id === created.loja.id) ? now : [...now, { ...created.loja, ativa: true }]));
  }, [created]);
  const title = screen.missing ? 'Não encontrado' : created ? 'Cliente criado' : TITLES[screen.route.tela];
  useEffect(() => {
    document.title = `${title} · TraceLead`;
  });

  // The same screens that have a menu today: the list, "Novo cliente" and the 404 have none.
  // The options of the reading note are under "Conversas" in the menu.
  const store = 'id' in screen.route && screen.route.id !== undefined && !screen.missing ? { id: screen.route.id, section: screen.route.tela === 'opcoes' || screen.route.tela === 'conversa' ? ('conversas' as const) : screen.route.tela } : null;
  const [waiting, setWaiting] = useWaitingCount(espera, store && screen.route.tela !== 'espera' ? waitingFeed(store.id) : null);
  // "Sem resposta" brings the number with its own list.
  const total = screen.route.tela === 'espera' && !screen.missing ? (screen.data as WaitingDto | undefined)?.total : undefined;
  useEffect(() => {
    if (total !== undefined) setWaiting(total);
  }, [total]);

  const section = screen.route.tela;
  /** The same screen in another store; what belongs to one store alone goes to its list. */
  const path = section === 'espera' ? '/sem-resposta' : section === 'relatorio' || section === 'novo' ? '' : section === 'conversa' ? '/conversas' : section === 'opcoes' ? '/leituras/opcoes' : `/${section}`;

  /** A plain click on a link to a migrated screen stays on this page. */
  function click(e: MouseEvent) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest('a');
    if (!link || link.target) return;
    if (link.origin !== window.location.origin || !parseRoute(link.pathname, new URLSearchParams(link.search))) {
      // A full load: asked here, so that the browser does not ask a second time.
      if (!mayLeave()) e.preventDefault();
      return;
    }
    e.preventDefault();
    go(link.href, 'push');
  }

  /**
   * A reading on its way when an action answers may have been asked before the action was done, and
   * would bring back what it changed: it is asked again.
   */
  const readAgain = () => {
    if (reading.current) read(shown.current.route, seq.current);
  };

  /** What an action of this visit brings; ignored once another screen was chosen. */
  const update = useCallback(
    (data: unknown) => {
      if (seq.current !== screen.seq) return;
      setScreen((now) => ({ ...now, data }));
      readAgain();
    },
    [screen.seq],
  );

  /** Like `update`, from what is on screen when the answer arrives. */
  const patch = (change: (now: ConversationDto) => ConversationDto) => {
    if (seq.current !== screen.seq) return;
    setScreen((now) => (now.data ? { ...now, data: change(now.data as ConversationDto) } : now));
    readAgain();
  };

  /** Reads this visit again after an action, keeping what is on screen until it arrives. */
  const reread = () => {
    if (seq.current === screen.seq) read(shown.current.route, screen.seq);
  };

  /** The conversation was ignored, and so erased: the list says so. */
  const ignored = (message: string) => {
    if (seq.current !== screen.seq || !('id' in screen.route)) return;
    // The conversation is gone: there is nothing of it left to save.
    setUnsaved(false);
    go(`/admin/c/${screen.route.id}/conversas`, 'push', message);
  };

  const push = (href: string) => go(href, 'push');

  function view() {
    if (screen.data === undefined) return <ScreenSkeleton tela={screen.route.tela} title={TITLES[screen.route.tela]} />;
    if (screen.route.tela === 'novo') return <NewStoreView data={screen.data as CreatedStore | null} update={update} />;
    if (screen.route.tela === 'espera' && !screen.missing) return <WaitingView data={screen.data as WaitingDto} reread={reread} />;
    if (!screen.missing) {
      if (screen.route.tela === 'relatorio') return <ReportView data={screen.data as ReportDto} />;
      if (screen.route.tela === 'contatos') return <ContactsView data={screen.data as ContactsDto} reread={reread} />;
      if (screen.route.tela === 'vendas') return <SalesView data={screen.data as SalesDto} update={update} reread={reread} />;
      if (screen.route.tela === 'exportacoes') return <ExportsView data={screen.data as ExportsDto} update={update} reread={reread} />;
      if (screen.route.tela === 'sistema') return <SystemView data={screen.data as SystemDto} update={update} reread={reread} stores={setLojas} />;
      if (screen.route.tela === 'atendimento') return <AttendanceView data={screen.data as AttendanceDto} go={push} />;
      if (screen.route.tela === 'leituras') return <ReadingsView data={screen.data as ReadingsDto} go={push} />;
      if (screen.route.tela === 'opcoes') return <OptionsView data={screen.data as OptionsDto} update={update} reread={reread} />;
      if (screen.route.tela === 'conversas') return <ConversationsView data={screen.data as ConversationsDto} aviso={screen.aviso} loading={!!screen.pending} go={push} />;
      if (screen.route.tela === 'conversa') return <ConversationView data={screen.data as ConversationDto} loading={!!screen.pending} patch={patch} reread={reread} ignored={ignored} />;
    }
    // A conversation that is not there answers without the list of stores.
    if (screen.route.tela === 'conversa' && screen.data && !(screen.data as { lojas?: unknown }).lojas) return <ConversationMissing />;
    return <h1>Cliente não encontrado</h1>;
  }

  return (
    <div className="shell" onClick={click}>
      <aside className="sidebar">
        <a className="brand" href="/">
          <img src="/static/icon.svg" alt="" width={24} height={24} />
          TraceLead
        </a>
        <StorePicker lojas={lojas} value={store?.id ?? ''} path={path} go={push} />
        {(store || screen.route.tela === 'espera') && <AdminMenu store={store} waiting={total ?? waiting} />}
      </aside>
      <div className="min-w-0">
        <TopHeader url={store && `/admin/api/lojas/${encodeURIComponent(store.id)}/whatsapp`} nome={usuario} data={hoje} />
        <main className="container" key={screen.seq}>
          {view()}
        </main>
      </div>
    </div>
  );
}
