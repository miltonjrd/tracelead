import type { Client, Contact, Sale } from '../db/schema.js';
import { centsToInput, formatMoney, formatPhone } from '../lib/format.js';
import { html, type SafeHtml } from '../lib/html.js';
import { addDays, formatDateBr, localDateTime } from '../lib/time.js';
import { hoursFromColumn, parseHours } from '../lib/businessHours.js';
import { SETTINGS_ERRORS } from '../services/conversations/settings.js';
import { CONVERSATION_MODES, type ConversationMode } from '../db/schema.js';
import type { WeeklyReport } from '../services/report.js';
import type { HealthReason } from '../services/connectionHealth.js';
import type { SessionStatus } from '../services/whatsappSessions.js';
import { healthNote } from './whatsapp.js';
import { ORIGEM_LABEL, STATUS_LABEL } from './labels.js';
import { ORIGENS } from '../db/schema.js';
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
function waitingLink(waiting: number, active: boolean): SafeHtml {
  return html`<a class="side-link${active ? ' active' : ''}" href="${ADMIN_URL}"${active ? html` aria-current="page"` : ''}>Sem resposta${alertBadge(waiting)}</a>`;
}

const adminNavOpen = html`<nav class="side-nav" aria-label="Admin" data-alert-feed="${ADMIN_FEED_URL}" data-alert-silent>
      <a class="side-link" href="/admin?todos=1">Clientes</a>`;

/** The menu of the "Sem resposta" page, which belongs to no single client. */
export function adminWaitingNav(waiting: number): SafeHtml {
  return html`${adminNavOpen}
      ${waitingLink(waiting, true)}
  </nav>`;
}

export function adminNav(client: Client, active: Section, clientCount: number, waiting: number): SafeHtml {
  return html`${adminNavOpen}
      ${waitingLink(waiting, false)}
      ${SECTIONS.map(
        ([key, label, path]) =>
          html`<a class="side-link${key === active ? ' active' : ''}" href="/admin/c/${client.id}${path}"${key === active ? html` aria-current="page"` : ''}>${label}</a>`,
      )}
  </nav>`;
}

function dateTime(ts: number, client: Client): string {
  const [d, t] = localDateTime(ts, client.timezone).split(' ');
  return `${formatDateBr(d!)} ${t!.slice(0, 5)}`;
}

function money(micros: number, client: Client): string {
  return formatMoney(Math.round(micros / 10_000), client.currency);
}

function ratio(value: number, cost: number): string {
  return cost > 0 ? `${(value / cost).toFixed(1).replace('.', ',')}×` : '—';
}

function pct(n: number, d: number): string {
  return d > 0 ? `${Math.round((n / d) * 100)}%` : '—';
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

export interface NewClientForm {
  name?: string;
  timezone?: string;
  adsCustomerId?: string;
  whatsappMode?: string;
  username?: string;
}

export function newClientPage(values: NewClientForm = {}, msg?: SafeHtml | ''): SafeHtml {
  const mode = values.whatsappMode === 'cloud' ? 'cloud' : 'baileys';
  return html`<div class="page-head"><h1>Novo cliente</h1></div>
    ${msg ?? ''}
    <form method="post" action="/admin/novo" class="card sale-edit">
      <div class="grid-form">
        <label>Nome<input name="name" value="${values.name ?? ''}" required maxlength="120"></label>
        <label>Fuso horário<input name="timezone" value="${values.timezone ?? 'America/Sao_Paulo'}" required></label>
        <label>ID da conta no Google Ads (opcional)<input name="adsCustomerId" inputmode="numeric" placeholder="123-456-7890" value="${values.adsCustomerId ?? ''}"></label>
        <label>WhatsApp
          <select name="whatsappMode">
            <option value="baileys"${mode === 'baileys' ? ' selected' : ''}>Conectar por QR code</option>
            <option value="cloud"${mode === 'cloud' ? ' selected' : ''}>API oficial (Cloud API)</option>
          </select>
        </label>
      </div>
      <h2 class="section-title">Acesso ao painel</h2>
      <div class="grid-form">
        <label>Usuário de login (opcional)<input name="username" autocomplete="off" value="${values.username ?? ''}"></label>
      </div>
      <p class="muted small">Se preencher o usuário, uma senha provisória é gerada e mostrada uma única vez; o cliente troca por uma própria no primeiro acesso.</p>
      <div class="row"><button class="btn btn-primary" type="submit">Criar cliente</button><a class="btn btn-secondary" href="/admin?todos=1">Cancelar</a></div>
    </form>`;
}

export function clientCreatedPage(client: Client, baseUrl: string, login: { username: string; password: string } | null): SafeHtml {
  return html`<div class="page-head"><h1>Cliente criado: ${client.name}</h1></div>
    <section class="card">
      <h2 class="section-title">Snippet para o site</h2>
      <pre class="code">${`<script src="${baseUrl}/t.js" data-client="${client.publicKey}" async></script>`}</pre>
    </section>
    ${login
      ? html`<section class="card">
          <h2 class="section-title">Login do cliente</h2>
          <dl class="facts"><dt>Usuário</dt><dd>${login.username}</dd><dt>Senha</dt><dd><code>${login.password}</code></dd></dl>
          <p class="muted small">Anote agora: a senha não será mostrada de novo.</p>
        </section>`
      : ''}
    <p><a class="btn btn-primary" href="/admin/c/${client.id}">Abrir o cliente</a></p>`;
}

export function reportPage(r: WeeklyReport, client: Client, lastSpend: string | null, isCurrentWeek: boolean): SafeHtml {
  const prev = addDays(r.start, -7);
  const next = addDays(r.start, 7);
  const custoConversa = r.totals.conversas && r.totals.costMicros ? money(r.totals.costMicros / r.totals.conversas, client) : '—';
  return html`<div class="page-head">
      <h1>Semana de ${formatDateBr(r.start)} a ${formatDateBr(r.end)}</h1>
      <div class="week-nav">
        <a class="btn btn-secondary btn-small" href="?semana=${prev}">← Anterior</a>
        ${isCurrentWeek ? '' : html`<a class="btn btn-secondary btn-small" href="?semana=${next}">Próxima →</a>`}
      </div>
    </div>
    <p class="muted">${lastSpend ? `Gasto sincronizado até ${formatDateBr(lastSpend)}.` : 'Gasto ainda não sincronizado com o Google Ads (veja Sistema).'}</p>

    <div class="tiles">
      <div class="tile"><span class="tile-label">Gasto</span><span class="tile-value">${money(r.totals.costMicros, client)}</span></div>
      <div class="tile"><span class="tile-label">Conversas</span><span class="tile-value">${r.totals.conversas}</span></div>
      <div class="tile"><span class="tile-label">Vendas</span><span class="tile-value">${r.totals.vendas}</span></div>
      <div class="tile"><span class="tile-label">Valor vendido</span><span class="tile-value">${formatMoney(r.totals.valorCentavos, client.currency)}</span></div>
      <div class="tile"><span class="tile-label">Retorno dos anúncios</span><span class="tile-value">${ratio(r.totals.valorAnuncioCentavos * 10_000, r.totals.costMicros)}</span></div>
      <div class="tile"><span class="tile-label">Custo por conversa</span><span class="tile-value">${custoConversa}</span></div>
    </div>

    <h2 class="section-title">Por campanha</h2>
    ${r.campaigns.length
      ? html`<div class="table-wrap"><table>
          <thead><tr><th>Campanha</th><th class="num">Gasto</th><th class="num">Cliques</th><th class="num">Conversas</th><th class="num">Vendas</th><th class="num">Valor</th><th class="num">Retorno</th></tr></thead>
          <tbody>${r.campaigns.map(
            (c) => html`<tr>
              <td>${c.name}</td>
              <td class="num">${money(c.costMicros, client)}</td>
              <td class="num">${c.adClicks}</td>
              <td class="num">${c.conversas}</td>
              <td class="num">${c.vendas}</td>
              <td class="num">${formatMoney(c.valorCentavos, client.currency)}</td>
              <td class="num">${ratio(c.valorCentavos * 10_000, c.costMicros)}</td>
            </tr>`,
          )}</tbody>
        </table></div>`
      : html`<p class="empty">Sem gasto nem conversas de anúncio nesta semana.</p>`}
    <p class="muted small">Retorno = valor vendido ÷ gasto. Conversas contam pela data da primeira mensagem; vendas, pela data em que foram marcadas.</p>

    <h2 class="section-title">Por origem</h2>
    ${r.origens.length
      ? html`<div class="table-wrap"><table>
          <thead><tr><th>Origem</th><th class="num">Conversas</th><th class="num">Vendas</th><th class="num">Valor</th></tr></thead>
          <tbody>${r.origens.map(
            (o) => html`<tr><td>${ORIGEM_LABEL[o.origem]}</td><td class="num">${o.conversas}</td><td class="num">${o.vendas}</td><td class="num">${formatMoney(o.valorCentavos, client.currency)}</td></tr>`,
          )}</tbody>
        </table></div>`
      : html`<p class="empty">Nenhuma conversa nesta semana.</p>`}

    <h2 class="section-title">Saúde do rastreio</h2>
    <dl class="facts">
      <div><dt>Cliques no botão do WhatsApp</dt><dd>${r.botaoCliques}</dd></div>
      <div><dt>Conversas ligadas a um clique</dt><dd>${r.conversasRastreadas} (${pct(r.conversasRastreadas, r.totals.conversas)} das conversas)</dd></div>
      <div><dt>Cliques que viraram conversa</dt><dd>${pct(r.conversasRastreadas, r.botaoCliques)}</dd></div>
      <div><dt>Contatos de dias anteriores ainda sem marcação</dt><dd>${r.pendentesMarcacao}</dd></div>
    </dl>`;
}

export function contactsPage(
  rows: { contact: Contact; gclid: string | null }[],
  client: Client,
  filtro: 'desconhecida' | 'todos',
  msg?: SafeHtml | '',
): SafeHtml {
  return html`<div class="page-head">
      <h1>Contatos</h1>
      <div class="segmented">
        <a class="${filtro === 'desconhecida' ? 'active' : ''}" href="?filtro=desconhecida">Sem origem</a>
        <a class="${filtro === 'todos' ? 'active' : ''}" href="?filtro=todos">Todos (60 dias)</a>
      </div>
    </div>
    ${msg ?? ''}
    ${rows.length
      ? html`<div class="table-wrap"><table>
          <thead><tr><th>Contato</th><th>Chegou</th><th>Rastreio</th><th>Status</th><th>Origem</th></tr></thead>
          <tbody>${rows.map(({ contact: c, gclid }) => {
            const action = `/admin/c/${client.id}/contatos/${c.id}/origem`;
            return html`<tr>
              <td><strong>${c.name ?? ''}</strong> <span class="muted nowrap">${formatPhone(c.phone)}</span></td>
              <td>${dateTime(c.firstMessageAt, client)}</td>
              <td>${c.clickId ? (gclid ? 'clique + gclid' : 'clique sem gclid') : '—'}</td>
              <td>${STATUS_LABEL[c.status]}</td>
              <td><form method="post" action="${action}" class="inline">
                <select name="origem" aria-label="Origem">${ORIGENS.map(
                  (o) => html`<option value="${o}"${o === c.origem ? ' selected' : ''}>${ORIGEM_LABEL[o]}</option>`,
                )}</select>
                <button class="btn btn-secondary btn-small" type="submit">Salvar</button>
              </form>
              <form method="post" action="/admin/c/${client.id}/contatos/${c.id}/ignorar" class="inline">
                <button class="btn btn-danger btn-small" type="submit" data-confirm="Ignorar este contato? Tudo o que foi registrado da conversa (texto, áudios, horários e ficha) é apagado e as próximas mensagens deste número não serão mais registradas. O contato, o funil e as vendas não mudam. Isto não pode ser desfeito.">Ignorar contato</button>
              </form></td>
            </tr>`;
          })}</tbody>
        </table></div>`
      : html`<p class="empty">${filtro === 'desconhecida' ? 'Nenhum contato sem origem nos últimos 60 dias.' : 'Nenhum contato nos últimos 60 dias.'}</p>`}`;
}

export function salesPage(rows: { sale: Sale; contact: Contact }[], client: Client, msg?: SafeHtml | ''): SafeHtml {
  return html`<div class="page-head"><h1>Vendas (60 dias)</h1></div>
    ${msg ?? ''}
    ${rows.length
      ? html`<div class="stack">${rows.map(({ sale: s, contact: c }) => {
          const [date, time] = localDateTime(s.soldAt, client.timezone).split(' ');
          const base = `/admin/c/${client.id}/vendas/${s.id}`;
          return html`<form method="post" action="${base}" class="card sale-edit">
            <div class="contact-head">
              <strong>${c.name ?? formatPhone(c.phone)}</strong>
              ${s.exportadaEm ? html`<span class="badge badge-warn">Enviada ao Ads em ${dateTime(s.exportadaEm, client)}</span>` : ''}
            </div>
            ${s.exportadaEm ? html`<p class="small muted">Alterar aqui não muda o que já está no Google Ads; corrija lá com um ajuste de conversão.</p>` : ''}
            <div class="grid-form">
              <label>Valor<input name="valor" inputmode="decimal" value="${centsToInput(s.valorCentavos)}" required></label>
              <label>Data<input type="date" name="data" value="${date}" required></label>
              <label>Hora<input type="time" name="hora" value="${time!.slice(0, 5)}" required></label>
              <label>Telefone do contato<input name="telefone" value="${c.phone}" required></label>
            </div>
            <div class="row">
              <button class="btn btn-primary btn-small" type="submit">Salvar</button>
              <button class="btn btn-danger btn-small" type="submit" formaction="${base}/excluir" data-confirm="Excluir esta venda?">Excluir</button>
            </div>
          </form>`;
        })}</div>`
      : html`<p class="empty">Nenhuma venda nos últimos 60 dias.</p>`}`;
}

export function exportsPage(
  stats: { lead: { prontos: number; foraDoPrazo: number }; venda: { prontos: number; foraDoPrazo: number }; anuncioSemIdentificador: number },
  files: { arquivo: string; tipo: 'lead' | 'venda'; linhas: number; valorCentavos: number; exportadoEm: number; importado: number }[],
  client: Client,
  names: { lead: string; venda: string },
  msg?: SafeHtml | '',
): SafeHtml {
  const base = `/admin/c/${client.id}/exportacoes`;
  const box = (tipo: 'lead' | 'venda', title: string) => {
    const s = stats[tipo];
    return html`<form method="post" action="${base}" class="card">
      <h3>${title}</h3>
      <p class="tile-value">${s.prontos}</p>
      <p class="muted small">prontos para enviar como “${tipo === 'lead' ? names.lead : names.venda}”${s.foraDoPrazo ? `; ${s.foraDoPrazo} com clique há mais de 90 dias (o Ads recusa)` : ''}</p>
      <input type="hidden" name="tipo" value="${tipo}">
      <button class="btn btn-primary" type="submit"${s.prontos ? '' : ' disabled'}>Gerar arquivo</button>
    </form>`;
  };
  return html`<div class="page-head"><h1>Exportações para o Google Ads</h1></div>
    ${msg ?? ''}
    <div class="two-col">${box('lead', 'Leads')}${box('venda', 'Vendas')}</div>
    ${stats.anuncioSemIdentificador
      ? html`<p class="muted small">${stats.anuncioSemIdentificador} contato(s) de anúncio chegaram sem identificador de clique (gclid, gbraid ou wbraid). Eles aparecem no relatório, mas não entram no arquivo.</p>`
      : ''}
    <p class="muted small">Gere o arquivo, baixe e envie em Google Ads → Metas → Conversões → Uploads. Depois marque como importado.</p>
    <p class="muted small">Conversões com gbraid ou wbraid exigem que a ação de conversão no Google Ads esteja com a contagem em “Todas”.</p>

    <h2 class="section-title">Arquivos gerados</h2>
    ${files.length
      ? html`<div class="table-wrap"><table>
          <thead><tr><th>Arquivo</th><th>Tipo</th><th class="num">Linhas</th><th class="num">Valor</th><th>Gerado</th><th>Status</th><th></th></tr></thead>
          <tbody>${files.map(
            (f) => html`<tr>
              <td><a href="${base}/${encodeURIComponent(f.arquivo)}">${f.arquivo}</a></td>
              <td>${f.tipo === 'lead' ? 'Lead' : 'Venda'}</td>
              <td class="num">${f.linhas}</td>
              <td class="num">${f.tipo === 'venda' ? formatMoney(f.valorCentavos, client.currency) : '—'}</td>
              <td>${dateTime(f.exportadoEm, client)}</td>
              <td>${f.importado ? 'Importado' : 'Aguardando upload'}</td>
              <td>${f.importado
                ? ''
                : html`<form method="post" action="${base}/${encodeURIComponent(f.arquivo)}/importado" class="inline">
                    <button class="btn btn-secondary btn-small" type="submit">Marcar importado</button>
                  </form>`}</td>
            </tr>`,
          )}</tbody>
        </table></div>`
      : html`<p class="empty">Nenhum arquivo gerado ainda.</p>`}`;
}

interface RunRow {
  status: 'rodando' | 'ok' | 'erro';
  detail: string | null;
  startedAt: number;
}

function runsTable(runs: RunRow[], client: Client): SafeHtml {
  if (!runs.length) return html`<p class="empty">Nunca rodou.</p>`;
  return html`<div class="table-wrap"><table>
    <thead><tr><th>Quando</th><th>Status</th><th>Detalhe</th></tr></thead>
    <tbody>${runs.map(
      (r) => html`<tr>
        <td>${dateTime(r.startedAt, client)}</td>
        <td><span class="badge ${r.status === 'ok' ? 'badge-ok' : r.status === 'erro' ? 'badge-error' : ''}">${r.status}</span></td>
        <td class="small">${r.detail ?? ''}</td>
      </tr>`,
    )}</tbody>
  </table></div>`;
}

function whatsappBaileysCard(base: string, status: SessionStatus, health?: HealthReason[]): SafeHtml {
  const label: Record<SessionStatus['state'], SafeHtml> = {
    conectado: html`<span class="badge badge-ok">Conectado</span>${status.state === 'conectado' && status.phone ? html` ${formatPhone(status.phone)}` : ''}`,
    conectando: html`<span class="badge badge-warn">Conectando</span>`,
    aguardando_qr: html`<span class="badge badge-warn">Aguardando o QR code ser escaneado</span>`,
    reconectando: html`<span class="badge badge-warn">Reconectando</span>`,
    qr_expirado: html`<span class="badge badge-error">QR expirado</span>`,
    desconectado_logout: html`<span class="badge badge-error">Desconectado pelo celular</span> A loja precisa escanear o QR code de novo.`,
    substituida: html`<span class="badge badge-error">Aberto em outro lugar</span> Este login do WhatsApp foi aberto por outro servidor. Conecte de novo para retomar aqui.`,
    desconectado: html`<span class="badge badge-error">Desconectado</span>`,
  };
  const canDisconnect = status.state !== 'desconectado' && status.state !== 'desconectado_logout';
  return html`<section class="card">
    <div class="contact-head">
      <h3>WhatsApp (Baileys)</h3>
      ${canDisconnect ? html`<form method="post" action="${base}/whatsapp/desconectar"><button class="btn btn-secondary btn-small" type="submit">Desconectar</button></form>` : ''}
    </div>
    ${healthNote(health)}
    <dl class="facts">
      <div><dt>Conexão</dt><dd>${label[status.state]}</dd></div>
    </dl>
    <p class="small muted">A loja conecta pelo QR code em <code>/painel/whatsapp</code>.</p>
  </section>`;
}

export function systemPage(opts: {
  client: Client;
  baseUrl: string;
  metaConfigured: { appSecret: boolean; verifyToken: boolean };
  googleAds: {
    configured: boolean;
    own: { developerToken: boolean; clientId: boolean; clientSecret: boolean; refreshToken: boolean };
    clientId: string;
    loginCustomerId: string;
    conversionNames: { lead: string; venda: string };
    ownConversionNames: { lead: string; venda: string };
    defaults: { clientId: string; loginCustomerId: string };
  };
  whatsapp: SessionStatus;
  whatsappHealth?: HealthReason[];
  backups: RunRow[];
  spendRuns: RunRow[];
  conversation: {
    keyConfigured: boolean;
    summary: { lastMessageAt: number | null; unavailableAudios: number };
    retentionRuns: RunRow[];
    /** Set when the form was refused: the values the admin sent, shown again. */
    form?: { error: string; values: Record<string, string | undefined> };
  };
  msg?: SafeHtml | '';
}): SafeHtml {
  const { client, baseUrl } = opts;
  const base = `/admin/c/${client.id}/sistema`;
  const yesNo = (ok: boolean) => (ok ? html`<span class="badge badge-ok">configurado</span>` : html`<span class="badge badge-error">faltando</span>`);
  const snippet = `<script src="${baseUrl}/t.js" data-client="${client.publicKey}" async></script>`;
  return html`<div class="page-head"><h1>Sistema</h1></div>
    ${opts.msg ?? ''}
    <section class="card">
      <h3>Instalação no site</h3>
      <p class="small">Cole antes do <code>&lt;/body&gt;</code> em todas as páginas. O script detecta sozinho os links de WhatsApp (wa.me e api.whatsapp.com). Para mudar a mensagem padrão, adicione <code>data-message="..."</code>.</p>
      <pre class="code">${snippet}</pre>
    </section>

    ${client.whatsappMode === 'cloud'
      ? html`<section class="card">
          <h3>WhatsApp (Cloud API)</h3>
          <dl class="facts">
            <div><dt>URL de callback do webhook</dt><dd><code>${baseUrl}/webhook</code></dd></div>
            <div><dt>Verify token (META_VERIFY_TOKEN)</dt><dd>${yesNo(opts.metaConfigured.verifyToken)}</dd></div>
            <div><dt>App secret (META_APP_SECRET)</dt><dd>${yesNo(opts.metaConfigured.appSecret)}</dd></div>
            <div><dt>Phone number ID deste cliente</dt><dd>${client.whatsappPhoneNumberId ? html`<code>${client.whatsappPhoneNumberId}</code>` : yesNo(false)}</dd></div>
          </dl>
          <p class="small muted">No app da Meta, assine o campo <code>messages</code> do webhook.</p>
        </section>`
      : whatsappBaileysCard(base, opts.whatsapp, opts.whatsappHealth)}

    <section class="card">
      <div class="contact-head">
        <h3>Gasto do Google Ads</h3>
        <form method="post" action="${base}/gasto"><button class="btn btn-secondary btn-small" type="submit"${opts.googleAds.configured && client.googleAdsCustomerId ? '' : ' disabled'}>Sincronizar agora</button></form>
      </div>
      <dl class="facts">
        <div><dt>Credenciais da API</dt><dd>${yesNo(opts.googleAds.configured)}</dd></div>
        <div><dt>Customer ID deste cliente</dt><dd>${client.googleAdsCustomerId ? html`<code>${client.googleAdsCustomerId}</code>` : yesNo(false)}</dd></div>
      </dl>
      <p class="small muted">Roda todo dia às 6h e relê os últimos 7 dias.</p>
      ${runsTable(opts.spendRuns, client)}
    </section>

    ${googleAdsForm(base, client, opts.googleAds)}

    ${conversationCard(base, client, opts.conversation)}

    <section class="card">
      <div class="contact-head">
        <h3>Backup do banco</h3>
        <form method="post" action="${base}/backup"><button class="btn btn-secondary btn-small" type="submit">Fazer backup agora</button></form>
      </div>
      <p class="small muted">Roda todo dia às 3h.</p>
      ${runsTable(opts.backups, client)}
    </section>`;
}


function googleAdsForm(base: string, client: Client, g: Parameters<typeof systemPage>[0]['googleAds']): SafeHtml {
  const secretHint = (own: boolean) => (own ? 'salvo; deixe em branco para manter' : 'usa o padrão do servidor');
  return html`<section class="card">
    <h3>Configuração do Google Ads deste cliente</h3>
    <p class="small muted">Tudo o que ficar em branco usa o padrão do servidor (variáveis <code>GOOGLE_ADS_*</code> e <code>CONVERSION_NAME_*</code> do <code>.env</code>). Preencha só o que for diferente para este cliente.</p>
    <form method="post" action="${base}/google-ads" class="sale-edit">
      <div class="grid-form">
        <label>ID da conta do cliente (Customer ID)<input name="customerId" inputmode="numeric" placeholder="123-456-7890" value="${client.googleAdsCustomerId ?? ''}"></label>
        <label>ID da conta administradora (MCC)<input name="loginCustomerId" inputmode="numeric" placeholder="${g.defaults.loginCustomerId || 'opcional'}" value="${g.loginCustomerId}"></label>
        <label>Developer token<input name="developerToken" type="password" autocomplete="off" placeholder="${secretHint(g.own.developerToken)}"></label>
        <label>OAuth client ID<input name="clientId" autocomplete="off" placeholder="${g.defaults.clientId ? 'padrão do servidor' : ''}" value="${g.clientId}"></label>
        <label>OAuth client secret<input name="clientSecret" type="password" autocomplete="off" placeholder="${secretHint(g.own.clientSecret)}"></label>
        <label>Refresh token<input name="refreshToken" type="password" autocomplete="off" placeholder="${secretHint(g.own.refreshToken)}"></label>
        <label>Conversão de lead<input name="conversionNameLead" placeholder="${g.conversionNames.lead}" value="${g.ownConversionNames.lead}"></label>
        <label>Conversão de venda<input name="conversionNameVenda" placeholder="${g.conversionNames.venda}" value="${g.ownConversionNames.venda}"></label>
      </div>
      <p class="small muted">Os campos secretos nunca são exibidos de volta. Para gerar o refresh token deste cliente: <code>npm run cli -- google-auth --id ${client.id}</code>.</p>
      <div class="row">
        <button class="btn btn-primary" type="submit">Salvar</button>
        <button class="btn btn-secondary" type="submit" name="limpar" value="1" formnovalidate>Voltar ao padrão do servidor</button>
      </div>
    </form>
  </section>`;
}


const MODE_LABEL: Record<ConversationMode, { name: string; hint: string }> = {
  off: { name: 'Desligado', hint: 'Nada das conversas é registrado.' },
  metrics: { name: 'Só horários', hint: 'Registra quem falou e quando, sem o texto nem o áudio. Alimenta a tela Atendimento.' },
  content: { name: 'Conteúdo', hint: 'Também guarda o texto e o áudio, criptografados, por 60 dias. Só você lê, no admin.' },
};

/** Monday first, as people read a week; the index is the weekday number of the stored hours (0 = domingo). */
const WEEK: [number, string][] = [[1, 'Segunda'], [2, 'Terça'], [3, 'Quarta'], [4, 'Quinta'], [5, 'Sexta'], [6, 'Sábado'], [0, 'Domingo']];

function conversationCard(base: string, client: Client, c: Parameters<typeof systemPage>[0]['conversation']): SafeHtml {
  const sent = c.form?.values;
  const mode = (CONVERSATION_MODES as readonly string[]).includes(sent?.modo ?? '') ? (sent!.modo as ConversationMode) : client.conversationMode;
  const hours = sent
    ? (() => {
        const parsed = parseHours(Array.from({ length: 7 }, (_, i) => (sent[`fechado_${i}`] ? null : { start: sent[`inicio_${i}`] ?? '', end: sent[`fim_${i}`] ?? '' })));
        return parsed instanceof Error ? null : parsed;
      })()
    : hoursFromColumn(client.businessHours);
  const inContent = client.conversationMode === 'content';
  const last = c.summary.lastMessageAt ? dateTime(c.summary.lastMessageAt, client) : 'nenhuma ainda';
  return html`<section class="card" id="conversas">
    <h3>Análise de conversas</h3>
    <p class="small muted">Escolha quanto do atendimento desta loja é registrado. Mudar o modo vale só para as mensagens seguintes.</p>
    ${c.keyConfigured ? '' : html`<p class="flash flash-erro" role="alert">${SETTINGS_ERRORS.semChave}</p>`}
    <form method="post" action="${base}/conversas" class="sale-edit">
      <fieldset class="stack">
        <legend class="small">Modo</legend>
        ${CONVERSATION_MODES.map(
          (m) => html`<label class="radio"><input type="radio" name="modo" value="${m}"${m === mode ? ' checked' : ''}${m === 'content' && !c.keyConfigured ? ' disabled' : ''}>
            <strong>${MODE_LABEL[m].name}</strong> <span class="small muted">${MODE_LABEL[m].hint}</span></label>`,
        )}
      </fieldset>
      ${inContent
        ? html`<p class="small">Guardar conversas autorizado por <strong>${client.conversationConsentBy ?? '—'}</strong>${client.conversationConsentAt ? ` em ${dateTime(client.conversationConsentAt, client)}` : ''}.</p>
            <label class="check"><input type="checkbox" name="apagar" value="1"> Estou ciente: ao sair de “Conteúdo”, o texto e os áudios guardados desta loja são apagados. Horários e fichas ficam.</label>`
        : html`<label class="check"><input type="checkbox" name="aceite" value="1"${sent?.aceite ? ' checked' : ''}> A loja autorizou guardar as conversas (necessário para “Conteúdo”).</label>`}

      <h4 class="section-title">Horário comercial</h4>
      <p class="small muted">Usado em Atendimento para separar o que começou dentro e fora do horário, inclusive nas conversas já registradas.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Dia</th><th>Início</th><th>Fim</th><th>Fechado</th></tr></thead>
        <tbody>${WEEK.map(([i, name]) => {
          const day = hours ? hours[i] : sent && !sent[`fechado_${i}`] ? { start: sent[`inicio_${i}`] ?? '', end: sent[`fim_${i}`] ?? '' } : null;
          const closed = hours ? day === null : Boolean(sent?.[`fechado_${i}`]);
          return html`<tr>
            <td>${name}</td>
            <td><input type="time" name="inicio_${i}" value="${day?.start ?? sent?.[`inicio_${i}`] ?? '08:00'}" aria-label="Início de ${name}"></td>
            <td><input type="time" name="fim_${i}" value="${day?.end ?? sent?.[`fim_${i}`] ?? '18:00'}" aria-label="Fim de ${name}"></td>
            <td><input type="checkbox" name="fechado_${i}" value="1"${closed ? ' checked' : ''} aria-label="${name} fechado"></td>
          </tr>`;
        })}</tbody>
      </table></div>

      <h4 class="section-title">Alerta de lead sem resposta</h4>
      ${client.conversationMode === 'off' ? html`<p class="small">Sem alerta de lead sem resposta: ligue “Só horários” ou “Conteúdo”.</p>` : ''}
      ${client.whatsappMode === 'cloud' ? html`<p class="small">Sem alerta de lead sem resposta no modo Cloud API.</p>` : ''}
      <label>Prazo do alerta (minutos do horário comercial)<input type="number" name="prazo" min="5" max="480" step="1" inputmode="numeric" value="${sent?.prazo ?? client.alertMinutes}" required></label>
      <div class="row"><button class="btn btn-primary" type="submit">Salvar</button></div>
    </form>

    <dl class="facts">
      <div><dt>Última mensagem registrada</dt><dd>${last}</dd></div>
      <div><dt>Áudios indisponíveis nos últimos 7 dias</dt><dd>${c.summary.unavailableAudios}</dd></div>
    </dl>
    <h4 class="section-title">Retenção</h4>
    <p class="small muted">Roda todo dia às 4h: apaga o texto e os áudios de conversas sem mensagem há 60 dias. Horários, tipos e fichas continuam.</p>
    ${runsTable(c.retentionRuns, client)}
  </section>`;
}
