import { html, type SafeHtml } from '../lib/html.js';
import { alertBadge, FEED_URL, soundBlockedNote } from './alerts.js';

/** Sidebar of the store panel. `waiting` is the number of overdue leads, or null for a store without the alert. */
export function panelNav(active: 'contatos' | 'resultados' | 'funil' | 'whatsapp', waiting: number | null = null): SafeHtml {
  const link = (key: typeof active, href: string, label: string, badge: SafeHtml | '' = '') =>
    html`<a class="side-link${key === active ? ' active' : ''}" href="${href}"${key === active ? html` aria-current="page"` : ''}>${label}${badge}</a>`;
  return html`<nav class="side-nav" aria-label="Painel"${waiting === null ? '' : html` data-alert-feed="${FEED_URL}"`}>
    ${link('contatos', '/painel', 'Contatos', waiting === null ? '' : alertBadge(waiting))}
    ${link('resultados', '/painel/resultados', 'Resultados')}
    ${link('funil', '/painel/funil', 'Funil')}
    ${link('whatsapp', '/painel/whatsapp', 'WhatsApp')}
  </nav>${waiting === null ? '' : soundBlockedNote()}`;
}
