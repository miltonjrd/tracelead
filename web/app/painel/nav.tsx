'use client';
import { usePathname } from 'next/navigation.js';
import { FEED_URL } from '../../lib/alerts/alerts.js';
import { useAlerts } from '../../lib/alerts/alerts-provider.js';
import { useFollow } from './follow.js';

// The menu of the four store screens, all of them Next's.
const ITEMS = [
  { key: 'contatos', href: '/painel', label: 'Contatos' },
  { key: 'resultados', href: '/painel/resultados', label: 'Resultados' },
  { key: 'funil', href: '/painel/funil', label: 'Funil' },
  { key: 'whatsapp', href: '/painel/whatsapp', label: 'WhatsApp' },
] as const;

/** Where the page is decides the marked item, and a layout does not see the path. */
function activeKey(path: string): (typeof ITEMS)[number]['key'] {
  const found = ITEMS.find((i) => i.href !== '/painel' && (path === i.href || path.startsWith(`${i.href}/`)));
  return found?.key ?? 'contatos';
}

/** `waiting` is the number of overdue leads the server read, or null without the alert; the feed then keeps it. */
export function PanelNav({ waiting }: { waiting: number | null }) {
  const active = activeKey(usePathname());
  const follow = useFollow();
  const count = useAlerts()?.state.count ?? waiting;
  return (
    <nav className="side-nav" aria-label="Painel" data-alert-feed={waiting === null ? undefined : FEED_URL}>
      {ITEMS.map((item) => (
        <a key={item.key} className={`side-link${item.key === active ? ' active' : ''}`} href={item.href} onClick={follow} aria-current={item.key === active ? 'page' : undefined}>
          {item.label}
          {item.key === 'contatos' && waiting !== null ? (
            <span id="alert-count" className="count alert-count" hidden={!count}>
              {count || ''}
            </span>
          ) : null}
        </a>
      ))}
    </nav>
  );
}
