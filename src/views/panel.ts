import type { Client, FunnelStage } from '../db/schema.js';
import { formatMoney, formatPhone } from '../lib/format.js';
import { html, SafeHtml } from '../lib/html.js';
import { localDate, formatDateBr } from '../lib/time.js';
import { PAGE_SIZE, PAGE_SIZES, type PanelRow } from '../services/panel.js';
import { dayTotal, expiry, listHref, periodLabel, periodShortcuts, when, type PanelData } from '../services/panelView.js';
import type { HealthReason } from '../services/connectionHealth.js';
import type { SessionStatus } from '../services/whatsappSessions.js';
import { ORIGENS } from '../db/schema.js';
import { ORIGEM_LABEL, ORIGENS_MANUAIS } from './labels.js';
import { alertBadge, alertControls, FEED_URL, soundBlockedNote } from './alerts.js';

function hx(action: string, id: number) {
  return html`method="post" action="${action}" hx-post="${action}" hx-target="#contato-${id}" hx-swap="outerHTML"`;
}

function expiryNote(lastMessageAt: number, now: number): SafeHtml | '' {
  const label = expiry(lastMessageAt, now);
  return label ? html` · <span class="expiry">${label}</span>` : '';
}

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

export function contactCard(row: PanelRow, client: Client, now: number, error?: string, moved = false, stages: FunnelStage[] = []): SafeHtml {
  const { contact: c, lastSale } = row;
  const base = `/painel/contatos/${c.id}`;
  const title = c.name ?? formatPhone(c.phone);

  let actions: SafeHtml;
  if (c.status === 'aberto') {
    actions = html`<div class="actions">
      <button class="btn btn-primary" type="button" data-modal-open="venda-modal-${c.id}">Vendeu</button>
      <dialog class="modal" id="venda-modal-${c.id}" aria-labelledby="venda-title-${c.id}"${error ? ' data-autoopen' : ''}>
        <form ${hx(`${base}/venda`, c.id)} class="sale-form">
          <h3 id="venda-title-${c.id}">Registrar venda</h3>
          ${error ? html`<p class="flash flash-erro" role="alert">${error}</p>` : ''}
          <label for="valor-${c.id}">Valor da venda${c.name ? ` para ${c.name}` : ''}</label>
          <span class="money"><span class="money-sign" aria-hidden="true">R$</span><input id="valor-${c.id}" name="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" required></span>
          <div class="modal-actions">
            <button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>
            <button class="btn btn-primary" type="submit">Confirmar</button>
          </div>
        </form>
      </dialog>
      <form ${hx(`${base}/nao-comprou`, c.id)}>
        <button class="btn btn-secondary" type="submit">Não comprou</button>
      </form>
    </div>`;
  } else {
    const label =
      c.status === 'vendeu' && lastSale
        ? html`<span class="status status-ok">Vendeu ${formatMoney(lastSale.valorCentavos, client.currency)}</span>`
        : html`<span class="status status-no">Não comprou</span>`;
    actions = html`<div class="actions resolved">
      ${label}
      <form ${hx(`${base}/reabrir`, c.id)}><button class="btn-link" type="submit">Desfazer</button></form>
    </div>`;
  }

  const origem = c.clickId
    ? ''
    : html`<button class="btn-link origem-open" type="button" data-modal-open="origem-modal-${c.id}">Alterar origem</button>
      <dialog class="modal" id="origem-modal-${c.id}" aria-labelledby="origem-title-${c.id}">
        <form ${hx(`${base}/origem`, c.id)} hx-trigger="change" class="origem">
          <h3 id="origem-title-${c.id}">Alterar origem</h3>
          <label for="origem-${c.id}">Como conheceu ${title}?</label>
          <select id="origem-${c.id}" name="origem">
            ${ORIGENS_MANUAIS.map(
              (o) => html`<option value="${o}"${o === c.origem ? ' selected' : ''}>${ORIGEM_LABEL[o]}</option>`,
            )}
          </select>
          <div class="modal-actions">
            <noscript><button class="btn btn-primary" type="submit">Salvar</button></noscript>
            <button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>
          </div>
        </form>
      </dialog>`;

  const arrived = `${when(c.firstMessageAt, client, now)}${c.lastMessageAt - c.firstMessageAt > 60_000 ? ` · última: ${when(c.lastMessageAt, client, now).toLowerCase()}` : ''}`;
  const alive = Math.max(c.lastMessageAt, c.statusAt);
  const etapa = stages.length
    ? html`<td data-label="Etapa">
      <form ${hx(`${base}/etapa`, c.id)} hx-trigger="change" class="stage-pick">
        <label class="sr-only" for="etapa-${c.id}">Etapa do funil de ${title}</label>
        <select id="etapa-${c.id}" name="etapa">
          <option value="">Sem etapa</option>
          ${stages.map((st) => html`<option value="${st.id}"${st.id === c.stageId ? ' selected' : ''}>${st.name}</option>`)}
        </select>
        <noscript><button class="btn btn-secondary" type="submit">Salvar</button></noscript>
      </form>
    </td>`
    : '';
  return html`<tr class="contact-row${moved ? ' moved' : ''}" id="contato-${c.id}">
    <td data-label="Contato">
      <strong>${title}</strong>
      ${c.name ? html`<a class="muted phone" href="https://wa.me/${c.phone.slice(1)}">${formatPhone(c.phone)}</a>` : ''}
    </td>
    <td data-label="Origem"><span class="badge badge-${c.origem}">${ORIGEM_LABEL[c.origem]}</span>${origem}</td>
    ${etapa}
    <td data-label="Data de contato" class="meta">${arrived}${expiryNote(alive, now)}</td>
    <td data-label="Ação">
      ${actions}
    </td>
  </tr>`;
}

export type { PanelData };

/** A marked contact is one ruled line of the day's ledger: who, what, how much, undo. */
export function ledgerRow(row: PanelRow, client: Client, error?: string, moved = false, stages: FunnelStage[] = []): SafeHtml {
  const { contact: c, lastSale } = row;
  const base = `/painel/contatos/${c.id}`;
  const title = c.name ?? formatPhone(c.phone);
  const result =
    c.status === 'vendeu' && lastSale
      ? html`<span class="ledger-val status-ok num">Vendeu ${formatMoney(lastSale.valorCentavos, client.currency)}</span>`
      : html`<span class="ledger-val status-no">Não comprou</span>`;
  const stage = c.stageId ? stages.find((st) => st.id === c.stageId) : undefined;
  return html`<li class="ledger-row${stage ? ' has-stage' : ''}${moved ? ' moved' : ''}" id="contato-${c.id}">
    <strong class="ledger-who">${title}</strong>
    ${stage ? html`<span class="badge badge-etapa">${stage.name}</span>` : ''}
    ${result}
    <form ${hx(`${base}/reabrir`, c.id)} class="inline"><button class="btn-link" type="submit">Desfazer</button></form>
    ${error ? html`<p class="flash flash-erro ledger-error" role="alert">${error}</p>` : ''}
  </li>`;
}

function dayTotalRow(resolvidos: PanelRow[], client: Client, periodo = false): SafeHtml | '' {
  const total = dayTotal(resolvidos, client, periodo);
  return total ? html`<li class="ledger-total"><span>${total.texto}</span><strong class="num">${total.valor}</strong></li>` : '';
}

const PAGER_ICONS = {
  first: '<path d="M7 5v14"/><path d="m18 6-6 6 6 6"/>',
  prev: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  last: '<path d="M17 5v14"/><path d="m6 6 6 6-6 6"/>',
} as const;

function pagerButton(kind: keyof typeof PAGER_ICONS, label: string, href: string | null): SafeHtml {
  const icon = html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${new SafeHtml(PAGER_ICONS[kind])}</svg>`;
  return href
    ? html`<a class="btn btn-secondary btn-icon" href="${href}" aria-label="${label}" title="${label}">${icon}</a>`
    : html`<span class="btn btn-secondary btn-icon" aria-disabled="true" role="link" aria-label="${label}" title="${label}">${icon}</span>`;
}

/** Page-size picker and first / previous / next / last buttons; shown whenever there is anything to page. */
function pagination(data: PanelData): SafeHtml | '' {
  if (data.total <= PAGE_SIZE) return '';
  const { page, pages } = data;
  const from = (page - 1) * data.size + 1;
  const to = Math.min(page * data.size, data.total);
  return html`<div class="pager">
    <form class="pager-size" method="get" action="/painel">
      ${data.q ? html`<input type="hidden" name="q" value="${data.q}">` : ''}
      ${data.origem ? html`<input type="hidden" name="origem" value="${data.origem}">` : ''}
      ${data.etapa ? html`<input type="hidden" name="etapa" value="${data.etapa}">` : ''}
      ${data.de ? html`<input type="hidden" name="de" value="${data.de}">` : ''}
      ${data.ate ? html`<input type="hidden" name="ate" value="${data.ate}">` : ''}
      <label for="por">Por página</label>
      <select id="por" name="por" data-autosubmit>
        ${PAGE_SIZES.map((n) => html`<option value="${n}"${n === data.size ? ' selected' : ''}>${n}</option>`)}
      </select>
      <noscript><button class="btn btn-secondary" type="submit">OK</button></noscript>
    </form>
    <span class="pager-range muted">${from}–${to} de ${data.total}</span>
    <nav class="pager-nav" aria-label="Paginação">
      ${pagerButton('first', 'Primeira página', page > 1 ? listHref(data, 1) : null)}
      ${pagerButton('prev', 'Página anterior', page > 1 ? listHref(data, page - 1) : null)}
      <span class="pager-page muted">${page} / ${pages}</span>
      ${pagerButton('next', 'Próxima página', page < pages ? listHref(data, page + 1) : null)}
      ${pagerButton('last', 'Última página', page < pages ? listHref(data, pages) : null)}
    </nav>
  </div>`;
}

/** The lists share one swap target so a mark moves the contact and refreshes every count. */
export function contactLists(
  data: PanelData,
  client: Client,
  now: number,
  opts: { movedId?: number; whatsappOff?: boolean; firstRun?: boolean } = {},
): SafeHtml {
  const card = (r: PanelRow) => contactCard(r, client, now, undefined, r.contact.id === opts.movedId, data.stages);
  const hasStages = data.stages.length > 0;
  const etapaNome = data.etapa === 'sem' ? 'Sem etapa' : data.stages.find((st) => String(st.id) === data.etapa)?.name;
  const criteria = html`${data.q ? html` para “${data.q}”` : ''}${data.origem ? html` com origem ${ORIGEM_LABEL[data.origem]}` : ''}${etapaNome ? html` na etapa “${etapaNome}”` : ''}${periodLabel(data) ? html` ${periodLabel(data)}` : ''}`;
  const periodo = !!(data.de || data.ate);
  const marcados = periodo ? 'Marcados' : 'Marcados hoje';
  const elsewhere = data.resolvidos.length ? `“${marcados}”` : '';
  const empty = data.q || data.origem || data.etapa || periodo
    ? // The same search runs over the other lists; say where the match is instead of "nothing found".
      elsewhere
      ? html`<p class="empty">Nenhum contato em aberto${criteria}. O resultado está em ${elsewhere}.</p>`
      : html`<p class="empty">Nenhum contato encontrado${criteria}.</p>`
    : opts.whatsappOff
    ? html`<p class="empty">Conecte o WhatsApp para começar. Os contatos só chegam depois da conexão.</p>`
    : opts.firstRun
      ? html`<p class="empty">Nenhum contato ainda. Quando alguém clicar no anúncio e chamar no WhatsApp, ele aparece aqui. Marcar Vendeu ou Não comprou é o que devolve as vendas ao Google Ads.</p>`
      : html`<p class="empty">Tudo marcado. Novos contatos do WhatsApp aparecem aqui.</p>`;
  return html`<div id="painel-lista">
    <h2 class="section-title">Contatos <span class="count">${data.total}</span></h2>
    ${periodo ? html`<p class="muted small">Contatos ${periodLabel(data)}, pela data do primeiro contato. <a class="btn-link" href="/painel">Voltar para hoje</a></p>` : ''}
    ${data.pendentes.length ? html`<table class="contacts">
      <thead><tr><th scope="col">Contato</th><th scope="col">Origem</th>${hasStages ? html`<th scope="col">Etapa</th>` : ''}<th scope="col">Data de contato</th><th scope="col"><span class="sr-only">Ação</span></th></tr></thead>
      <tbody>${data.pendentes.map(card)}</tbody>
    </table>${pagination(data)}` : empty}
    ${data.resolvidos.length
      ? html`<h2 class="section-title">${marcados} <span class="count">${data.resolvidos.length}</span></h2>
          <ol class="ledger">${data.resolvidos.map((r) => ledgerRow(r, client, undefined, r.contact.id === opts.movedId, data.stages))}${dayTotalRow(data.resolvidos, client, periodo)}</ol>`
      : ''}
  </div>`;
}

/**
 * Toast the mark actions report into: fixed on screen so it is seen from anywhere in a long list,
 * swapped out of band after each mark. Marks carry an undo for the contact that just moved.
 */
export function avisoRegion(message?: string, fresh = false, undoContactId?: number): SafeHtml {
  const undo = undoContactId
    ? html` <form method="post" action="/painel/contatos/${undoContactId}/reabrir" hx-post="/painel/contatos/${undoContactId}/reabrir" class="inline"><button class="btn-link aviso-undo" type="submit">Desfazer</button></form>`
    : '';
  return html`<p id="painel-aviso" class="flash flash-ok aviso" role="status" aria-live="polite" tabindex="-1" data-fresh="${fresh ? '1' : '0'}"${message ? '' : ' hidden'}>${message ?? ''}${message ? undo : ''}</p>`;
}

/** Chip in the header: the whole product stops working silently if this connection drops. */
function connectionChip(client: Client, status?: SessionStatus, health?: HealthReason[]): SafeHtml | '' {
  if (client.whatsappMode !== 'baileys' || !status) return '';
  switch (status.state) {
    case 'conectado':
      if (health?.length) return html`<span class="chip chip-warn">WhatsApp sem receber? Confira</span>`;
      return html`<span class="chip chip-ok">WhatsApp conectado</span>`;
    case 'conectando':
    case 'reconectando':
    case 'aguardando_qr':
      return html`<span class="chip chip-warn">WhatsApp conectando…</span>`;
    default:
      return html`<span class="chip chip-error">WhatsApp desconectado</span>`;
  }
}

function periodLinks(data: PanelData, today: string): SafeHtml {
  return html`${periodShortcuts(today).map((o) => {
    const active = data.de === o.de && data.ate === o.ate;
    const params = new URLSearchParams();
    if (data.q) params.set('q', data.q);
    if (data.origem) params.set('origem', data.origem);
    if (data.etapa) params.set('etapa', data.etapa);
    if (data.size !== PAGE_SIZE) params.set('por', String(data.size));
    if (o.de) params.set('de', o.de);
    if (o.ate) params.set('ate', o.ate);
    const qs = params.toString();
    return html`<a class="period-link${active ? ' active' : ''}" href="/painel${qs ? `?${qs}` : ''}"${active ? html` aria-current="true"` : ''}>${o.label}</a>`;
  })}`;
}

export function panelPage(
  data: PanelData,
  client: Client,
  now: number,
  status?: SessionStatus,
  hasContacts = true,
  health?: HealthReason[],
  /** The inside of the "Sem resposta" container, or null for a store without the alert. */
  waiting: SafeHtml | null = null,
): SafeHtml {
  const today = localDate(now, client.timezone);
  const off = client.whatsappMode === 'baileys' && !!status && status.state !== 'conectado';
  // While (re)connecting the chip already says so; the "disconnected" alert would be wrong.
  const connecting = status?.state === 'conectando' || status?.state === 'reconectando' || status?.state === 'aguardando_qr';
  return html`<section class="panel-col">
    <div class="page-head">
      <h1>${client.name}</h1>
      <p class="muted">${formatDateBr(localDate(now, client.timezone))}</p>
      ${connectionChip(client, status, health)}
    </div>
    ${off && !connecting
      ? html`<p class="flash flash-erro" role="alert">WhatsApp desconectado. Conecte para receber novos contatos</p>`
      : ''}
    <form class="search" method="get" action="/painel" role="search">
      <label class="sr-only" for="busca">Pesquisar contatos</label>
      <input id="busca" type="search" name="q" value="${data.q}" placeholder="Pesquisar por nome ou telefone" autocomplete="off">
      <label class="sr-only" for="filtro-origem">Filtrar por origem</label>
      <select id="filtro-origem" name="origem" data-autosubmit>
        <option value="">Todas as origens</option>
        ${ORIGENS.map((o) => html`<option value="${o}"${o === data.origem ? ' selected' : ''}>${ORIGEM_LABEL[o]}</option>`)}
      </select>
      ${data.stages.length
        ? html`<label class="sr-only" for="filtro-etapa">Filtrar por etapa</label>
      <select id="filtro-etapa" name="etapa" data-autosubmit>
        <option value="">Todas as etapas</option>
        <option value="sem"${data.etapa === 'sem' ? ' selected' : ''}>Sem etapa</option>
        ${data.stages.map((st) => html`<option value="${st.id}"${String(st.id) === data.etapa ? ' selected' : ''}>${st.name}</option>`)}
      </select>`
        : ''}
      <button class="btn btn-secondary btn-icon" type="submit" aria-label="Pesquisar" title="Pesquisar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
      ${data.size !== PAGE_SIZE ? html`<input type="hidden" name="por" value="${data.size}">` : ''}
      ${data.q || data.origem || data.etapa || data.de || data.ate ? html`<a class="btn-link" href="/painel">Limpar</a>` : ''}
      <div class="search-period">
        <label for="de">De</label>
        <input id="de" type="date" name="de" value="${data.de}" max="${today}">
        <label for="ate">até</label>
        <input id="ate" type="date" name="ate" value="${data.ate}" max="${today}">
      </div>
    </form>
    <nav class="period-shortcuts" aria-label="Período">
      ${periodLinks(data, today)}
    </nav>
    ${avisoRegion()}
    ${waiting === null ? '' : html`${alertControls()}<div id="sem-resposta">${waiting}</div>`}
    ${contactLists(data, client, now, { whatsappOff: off, firstRun: !hasContacts })}
  </section>`;
}
