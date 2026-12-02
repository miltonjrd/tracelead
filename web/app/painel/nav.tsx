'use client';
import { usePathname } from 'next/navigation.js';

const FEED_URL = '/painel/sem-resposta';

// The same items, order and addresses as `panelNav` in `src/views/panel.ts`; a test compares them.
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

/** `waiting` is the number of overdue leads, or null for a store without the alert. */
export function PanelNav({ waiting }: { waiting: number | null }) {
  const active = activeKey(usePathname());
  return (
    <nav className="side-nav" aria-label="Painel" data-alert-feed={waiting === null ? undefined : FEED_URL}>
      {ITEMS.map((item) => (
        <a key={item.key} className={`side-link${item.key === active ? ' active' : ''}`} href={item.href} aria-current={item.key === active ? 'page' : undefined}>
          {item.label}
          {item.key === 'contatos' && waiting !== null ? (
            <span id="alert-count" className="count alert-count" hidden={!waiting}>
              {waiting || ''}
            </span>
          ) : null}
        </a>
      ))}
    </nav>
  );
}
