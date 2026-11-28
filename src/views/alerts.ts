import { formatPhone } from '../lib/format.js';
import { html, type SafeHtml } from '../lib/html.js';
import type { OverdueLead } from '../services/waits.js';
import { formatSpan } from './conversations.js';

export const FEED_URL = '/painel/sem-resposta';
const STALE_WARNING = 'WhatsApp desconectado: a lista de leads sem resposta pode estar desatualizada.';

/** The number beside a menu item; it keeps its place, hidden, while nothing waits. */
export function alertBadge(count: number, oob = false): SafeHtml {
  return html`<span id="alert-count" class="count alert-count"${oob ? html` hx-swap-oob="true"` : ''}${count ? '' : ' hidden'}>${count || ''}</span>`;
}

const who = (l: OverdueLead) => l.name ?? formatPhone(l.phone);

/** Inside of the "Sem resposta" container: the stale-list warning and the overdue leads, never any message. */
export function alertBlock(leads: OverdueLead[], connected: boolean, now: number): SafeHtml {
  return html`${connected ? '' : html`<p class="flash flash-erro" role="alert">${STALE_WARNING}</p>`}
    ${leads.length
      ? html`<section class="card waiting" aria-labelledby="waiting-title">
          <h2 class="section-title" id="waiting-title">Sem resposta <span class="count">${leads.length}</span></h2>
          <ul class="waiting-list">${leads.map(
            (l) => html`<li>
              <span><strong>${who(l)}</strong> <span class="muted">espera há ${formatSpan(now - l.startAt)}</span></span>
              <form method="post" action="${FEED_URL}/${l.contactId}/dispensar" hx-post="${FEED_URL}/${l.contactId}/dispensar" hx-target="#sem-resposta" hx-swap="innerHTML">
                <input type="hidden" name="ate" value="${l.lastClientAt}">
                <button class="btn btn-secondary btn-small" type="submit">Não precisa responder</button>
              </form>
            </li>`,
          )}</ul>
        </section>`
      : ''}`;
}

/** What the browser polls: the block ready to show, and the texts of each wait's desktop notification. */
export function alertFeed(leads: OverdueLead[], connected: boolean, now: number) {
  return {
    connected,
    count: leads.length,
    blockHtml: alertBlock(leads, connected, now).value,
    items: leads.map((l) => ({ key: `${l.contactId}:${l.startAt}`, title: 'Lead sem resposta', body: `${who(l)} espera há ${formatSpan(now - l.startAt)}` })),
    /** "{n}" is how many of them are new to this browser. */
    summaryTitle: '{n} leads sem resposta',
  };
}

/** On every panel page, since the browser may hold the sound on any of them. */
export function soundBlockedNote(): SafeHtml {
  return html`<p class="flash flash-erro sound-blocked" data-alert-gesture role="status" hidden>Toque na tela para liberar o som dos alertas.</p>`;
}

/** Activation and the two switches of this browser; `public/alerts.js` shows the ones that apply. */
export function alertControls(): SafeHtml {
  return html`<div class="alert-controls" data-alert-controls>
    <button class="btn btn-secondary btn-small" type="button" data-alert-enable hidden>Ativar alertas</button>
    <label class="check" data-alert-pref hidden><input type="checkbox" data-alert-sound> Som</label>
    <label class="check" data-alert-pref hidden><input type="checkbox" data-alert-notify> Notificação no Windows</label>
    <p class="small" data-alert-blocked role="status" hidden>Notificações bloqueadas neste navegador. Libere nas permissões do site para receber no Windows.</p>
  </div>`;
}
