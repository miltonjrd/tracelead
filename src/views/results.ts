import type { Client } from '../db/schema.js';
import { formatMoney } from '../lib/format.js';
import { html, type SafeHtml } from '../lib/html.js';
import { formatDateBr } from '../lib/time.js';
import type { ResultsPeriod, ResultsReport } from '../services/results.js';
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
  const shortcut = (key: '7' | '30' | '90', label: string) =>
    html`<a class="${period.atalho === key ? 'active' : ''}" href="${BASE}?atalho=${key}">${label}</a>`;
  return html`<div class="page-head">
      <h1>Resultados</h1>
      <div class="segmented">${shortcut('7', '7 dias')}${shortcut('30', '30 dias')}${shortcut('90', '90 dias')}</div>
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
    </div>
    ${r.pendentes
      ? html`<p class="muted small">${r.pendentes} contato(s) deste período ainda sem marcação: marque Vendeu ou Não comprou para a taxa de conversão ficar certa.</p>`
      : ''}`;
}

export function resultsPage(report: ResultsReport, client: Client, period: ResultsPeriod): SafeHtml {
  return html`${periodHead(period)}${tiles(report, client)}`;
}
