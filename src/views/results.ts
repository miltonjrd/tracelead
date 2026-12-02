import type { Client } from '../db/schema.js';
import { formatMoney } from '../lib/format.js';
import { html, type SafeHtml } from '../lib/html.js';
import type { AttendanceReport } from '../services/attendance.js';
import { bandsTable, formatSpan } from './conversations.js';
import { ORIGEM_LABEL } from './labels.js';
import { formatDateBr } from '../lib/time.js';
import type { ResultsPeriod, ResultsReport, ResultsSeries } from '../services/results.js';
import { chartGeometry, pointLabel } from '../services/resultsDto.js';
import { flash } from './layout.js';

const BASE = '/painel/resultados';

function percent(share: number | null): string {
  return share === null ? '—' : `${(share * 100).toFixed(1).replace('.', ',')}%`;
}

function periodNotice(period: ResultsPeriod): SafeHtml | '' {
  if (period.notice === 'invertido') return flash('erro', 'A data inicial vem depois da final. Mostrando os últimos 7 dias.');
  if (period.notice === 'limite') return flash('erro', `O período máximo é de 366 dias. Mostrando os 366 dias até ${formatDateBr(period.ate)}.`);
  return '';
}

function periodHead(period: ResultsPeriod): SafeHtml {
  const shortcut = (key: NonNullable<ResultsPeriod['atalho']>, label: string) =>
    html`<a class="${period.atalho === key ? 'active' : ''}" href="${BASE}?atalho=${key}">${label}</a>`;
  return html`<div class="page-head">
      <h1>Resultados</h1>
      <div class="segmented">${shortcut('hoje', 'Hoje')}${shortcut('ontem', 'Ontem')}${shortcut('7', '7 dias')}${shortcut('30', '30 dias')}${shortcut('90', '90 dias')}</div>
    </div>
    ${periodNotice(period)}
    <form method="get" action="${BASE}" class="row period-form">
      <label>De<input type="date" name="de" value="${period.de}" required></label>
      <label>Até<input type="date" name="ate" value="${period.ate}" required></label>
      <button class="btn btn-secondary" type="submit">Ver</button>
    </form>
    <p class="muted small">De ${formatDateBr(period.de)} a ${formatDateBr(period.ate)}.</p>`;
}

function tiles(r: ResultsReport, client: Client): SafeHtml {
  const money = (cents: number | null) => (cents === null ? '—' : formatMoney(cents, client.currency));
  const tile = (label: string, value: string) => html`<div class="tile"><span class="tile-label">${label}</span><span class="tile-value">${value}</span></div>`;
  return html`<div class="tiles">
      ${tile('Conversas', String(r.conversas))}
      ${tile('Vendas', String(r.vendas))}
      ${tile('Valor vendido', money(r.valorCentavos))}
      ${tile('Ticket médio', money(r.ticketMedioCentavos))}
      ${tile('Maior venda', money(r.maiorVendaCentavos))}
      ${tile('Taxa de conversão', percent(r.taxaConversao))}
      ${tile('Não comprou', String(r.naoComprou))}
    </div>
    ${r.pendentes
      ? html`<p class="muted small">${r.pendentes} contato(s) deste período ainda sem marcação: marque Vendeu ou Não comprou para a taxa de conversão ficar certa.</p>`
      : ''}`;
}

// The chart is drawn on the server as SVG and styled by `.chart*` in public/app.css: the CSP allows no inline style.
// Its two series colors (#4a86d8 conversas, #15803d vendas) pass `validate_palette.js` against the white surface.
function chart(series: ResultsSeries): SafeHtml {
  const c = chartGeometry(series);
  return html`<svg class="chart" viewBox="0 0 ${c.largura} ${c.altura}" role="img" aria-label="${c.rotulo}">
      ${c.linhas.map(
        (l) => html`<line x1="${l.x1}" x2="${l.x2}" y1="${l.y}" y2="${l.y}" class="chart-grid"/><text x="${l.textoX}" y="${l.textoY}" text-anchor="end" class="chart-axis">${l.texto}</text>`,
      )}
      ${c.barras.map(
        (g) => html`<g class="bar bar-${g.tipo}"><title>${g.texto}</title><rect x="${g.x}" y="${g.y}" width="${g.largura}" height="${g.altura}" fill="transparent"/><path d="${g.d}"/></g>`,
      )}
      ${c.eixo.map((e) => html`<text x="${e.x}" y="${e.y}" text-anchor="middle" class="chart-axis">${e.texto}</text>`)}
    </svg>`;
}

function chartSection(series: ResultsSeries): SafeHtml {
  return html`<h2 class="section-title">${series.granularity === 'dia' ? 'Por dia' : 'Por semana'}</h2>
    <p class="chart-legend small"><span><i class="swatch swatch-conversas" aria-hidden="true"></i>Conversas</span><span><i class="swatch swatch-vendas" aria-hidden="true"></i>Vendas</span></p>
    ${chart(series)}
    <details class="small"><summary>Ver os números em tabela</summary>
      <div class="table-wrap"><table>
        <thead><tr><th>${series.granularity === 'dia' ? 'Dia' : 'Semana'}</th><th class="num">Conversas</th><th class="num">Vendas</th></tr></thead>
        <tbody>${series.points.map((p) => html`<tr><td>${pointLabel(p)}</td><td class="num">${p.conversas}</td><td class="num">${p.vendas}</td></tr>`)}</tbody>
      </table></div>
    </details>`;
}

function breakdowns(r: ResultsReport, client: Client): SafeHtml {
  const money = (cents: number) => formatMoney(cents, client.currency);
  return html`<h2 class="section-title">Por origem</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Origem</th><th class="num">Conversas</th><th class="num">Vendas</th><th class="num">Valor</th></tr></thead>
      <tbody>${r.origens.map((o) => html`<tr><td>${ORIGEM_LABEL[o.origem]}</td><td class="num">${o.conversas}</td><td class="num">${o.vendas}</td><td class="num">${money(o.valorCentavos)}</td></tr>`)}</tbody>
    </table></div>

    <h2 class="section-title">Por campanha</h2>
    ${r.campanhas.length
      ? html`<div class="table-wrap"><table>
          <thead><tr><th>Campanha</th><th class="num">Conversas</th><th class="num">Vendas</th><th class="num">Valor</th></tr></thead>
          <tbody>${r.campanhas.map((c) => html`<tr><td>${c.name}</td><td class="num">${c.conversas}</td><td class="num">${c.vendas}</td><td class="num">${money(c.valorCentavos)}</td></tr>`)}</tbody>
        </table></div>`
      : html`<p class="empty">Nenhum contato de anúncio neste período.</p>`}

    ${r.etapas.length
      ? html`<h2 class="section-title">Por etapa do funil</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Etapa</th><th class="num">Contatos</th></tr></thead>
          <tbody>${r.etapas.map((e) => html`<tr><td>${e.name}</td><td class="num">${e.contatos}</td></tr>`)}</tbody>
        </table></div>`
      : ''}`;
}

/** Response times of the store's chats; only counts and bands, never who or what was said. */
function attendanceBlock(r: AttendanceReport, overdue: number | null): SafeHtml {
  const tile = (label: string, value: string) => html`<div class="tile"><span class="tile-label">${label}</span><span class="tile-value">${value}</span></div>`;
  // A wait of an older chat can fall due in a period with no new conversation: the cards still show it.
  if (r.total + r.waiting === 0 && !overdue) {
    return html`<h2 class="section-title">Atendimento</h2><p class="empty">Nenhuma conversa registrada neste período.</p>`;
  }
  return html`<h2 class="section-title">Atendimento</h2>
    <div class="tiles">
      ${tile('Conversas atendidas', String(r.total - r.buckets.sem))}
      ${tile('Mediana da primeira resposta', r.medianMs === null ? '—' : formatSpan(r.medianMs))}
      ${tile('Sem resposta', String(r.buckets.sem))}
      ${tile('Conversas com follow-up', String(r.followUp.conversations))}
      ${overdue === null ? '' : tile('Esperas acima do prazo', String(overdue))}
    </div>
    ${r.waiting ? html`<p class="muted small">${r.waiting} conversa(s) ainda dentro das primeiras 24 h, sem resposta: não entram nas faixas.</p>` : ''}
    <h3 class="section-title">Tempo da primeira resposta</h3>
    ${bandsTable(r.buckets, r.total)}
    <p class="muted small">Sem resposta = a loja não mandou nenhuma mensagem até 24 h depois da primeira do cliente.</p>`;
}

/** `attendance` is null for a store whose conversation analysis is off: the block is left out. `overdue` is null for a store without the alert. */
export function resultsPage(report: ResultsReport, client: Client, period: ResultsPeriod, attendance: AttendanceReport | null = null, overdue: number | null = null): SafeHtml {
  const empty = report.conversas === 0 && report.vendas === 0;
  return html`${periodHead(period)}${tiles(report, client)}
    ${empty ? html`<p class="empty">Nenhuma conversa nem venda neste período.</p>` : html`${chartSection(report.series)}${breakdowns(report, client)}`}
    ${attendance ? attendanceBlock(attendance, overdue) : ''}`;
}
