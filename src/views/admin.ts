import type { Client } from '../db/schema.js';
import { html, type SafeHtml } from '../lib/html.js';
import { ADMIN_FEED_URL, ADMIN_URL, alertBadge } from './alerts.js';

type Section = 'relatorio' | 'atendimento' | 'conversas' | 'leituras' | 'contatos' | 'vendas' | 'exportacoes' | 'sistema';

const SECTIONS: [Section, string, string][] = [
  ['relatorio', 'Relatório', ''],
  ['atendimento', 'Atendimento', '/atendimento'],
  ['conversas', 'Conversas', '/conversas'],
  ['leituras', 'Leituras', '/leituras'],
  ['contatos', 'Contatos', '/contatos'],
  ['vendas', 'Vendas', '/vendas'],
  ['exportacoes', 'Exportações', '/exportacoes'],
  ['sistema', 'Sistema', '/sistema'],
];

/** "Sem resposta" in every admin menu, counted by the same poll as the panel but silent. */
function waitingLink(waiting: number): SafeHtml {
  return html`<a class="side-link" href="${ADMIN_URL}">Sem resposta${alertBadge(waiting)}</a>`;
}

const adminNavOpen = html`<nav class="side-nav" aria-label="Admin" data-alert-feed="${ADMIN_FEED_URL}" data-alert-silent>
      <a class="side-link" href="/admin?todos=1">Clientes</a>`;

export function adminNav(client: Client, active: Section, clientCount: number, waiting: number): SafeHtml {
  return html`${adminNavOpen}
      ${waitingLink(waiting)}
      ${SECTIONS.map(
        ([key, label, path]) =>
          html`<a class="side-link${key === active ? ' active' : ''}" href="/admin/c/${client.id}${path}"${key === active ? html` aria-current="page"` : ''}>${label}</a>`,
      )}
  </nav>`;
}

export function clientListPage(list: Client[]): SafeHtml {
  const novo = html`<a class="btn btn-primary btn-small" href="/admin/novo">Novo cliente</a>`;
  if (!list.length) {
    return html`<div class="page-head"><h1>Nenhum cliente ainda</h1>${novo}</div>
      <p class="muted">Crie o primeiro para começar a rastrear.</p>`;
  }
  return html`<div class="page-head"><h1>Clientes</h1>${novo}</div>
    <ul class="list">${list.map(
      (c) => html`<li class="contact-head">
        <a href="/admin/c/${c.id}">${c.name}</a>
        ${c.active ? '' : html`<span class="badge badge-warn">Desativado</span>`}
        <form method="post" action="/admin/c/${c.id}/${c.active ? 'desativar' : 'ativar'}" class="inline">
          <button class="btn btn-secondary btn-small" type="submit">${c.active ? 'Desativar' : 'Reativar'}</button>
        </form>
      </li>`,
    )}</ul>`;
}
