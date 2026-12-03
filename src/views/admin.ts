import { CONVERSATION_MODES, type Client } from '../db/schema.js';
import { parseHours } from '../lib/businessHours.js';
import { html, type SafeHtml } from '../lib/html.js';
import type { ExportsDto, RunDto, SystemDto, WhatsAppCardDto } from '../services/adminSystemView.js';
import { healthLinesNote } from './whatsapp.js';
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

export function exportsPage(data: ExportsDto, msg?: SafeHtml | ''): SafeHtml {
  const base = `/admin/c/${data.loja.id}/exportacoes`;
  return html`<div class="page-head"><h1>Exportações para o Google Ads</h1></div>
    ${msg ?? ''}
    <div class="two-col">${data.caixas.map(
      (c) => html`<form method="post" action="${base}" class="card">
      <h3>${c.titulo}</h3>
      <p class="tile-value">${c.prontos}</p>
      <p class="muted small">${c.texto}</p>
      <input type="hidden" name="tipo" value="${c.tipo}">
      <button class="btn btn-primary" type="submit"${c.prontos ? '' : ' disabled'}>Gerar arquivo</button>
    </form>`,
    )}</div>
    ${data.semIdentificador ? html`<p class="muted small">${data.semIdentificador}</p>` : ''}
    <p class="muted small">Gere o arquivo, baixe e envie em Google Ads → Metas → Conversões → Uploads. Depois marque como importado.</p>
    <p class="muted small">Conversões com gbraid ou wbraid exigem que a ação de conversão no Google Ads esteja com a contagem em “Todas”.</p>

    <h2 class="section-title">Arquivos gerados</h2>
    ${data.arquivos.length
      ? html`<div class="table-wrap"><table>
          <thead><tr><th>Arquivo</th><th>Tipo</th><th class="num">Linhas</th><th class="num">Valor</th><th>Gerado</th><th>Status</th><th></th></tr></thead>
          <tbody>${data.arquivos.map(
            (f) => html`<tr>
              <td><a href="${f.href}">${f.arquivo}</a></td>
              <td>${f.tipo}</td>
              <td class="num">${f.linhas}</td>
              <td class="num">${f.valor}</td>
              <td>${f.gerado}</td>
              <td>${f.status}</td>
              <td>${f.importado
                ? ''
                : html`<form method="post" action="${f.href}/importado" class="inline">
                    <button class="btn btn-secondary btn-small" type="submit">Marcar importado</button>
                  </form>`}</td>
            </tr>`,
          )}</tbody>
        </table></div>`
      : html`<p class="empty">Nenhum arquivo gerado ainda.</p>`}`;
}

function runsTable(runs: RunDto[]): SafeHtml {
  if (!runs.length) return html`<p class="empty">Nunca rodou.</p>`;
  return html`<div class="table-wrap"><table>
    <thead><tr><th>Quando</th><th>Status</th><th>Detalhe</th></tr></thead>
    <tbody>${runs.map(
      (r) => html`<tr>
        <td>${r.quando}</td>
        <td><span class="badge ${r.status === 'ok' ? 'badge-ok' : r.status === 'erro' ? 'badge-error' : ''}">${r.status}</span></td>
        <td class="small">${r.detalhe}</td>
      </tr>`,
    )}</tbody>
  </table></div>`;
}

function whatsappBaileysCard(base: string, w: Extract<WhatsAppCardDto, { modo: 'baileys' }>): SafeHtml {
  return html`<section class="card">
    <div class="contact-head">
      <h3>WhatsApp (Baileys)</h3>
      ${w.podeDesconectar ? html`<form method="post" action="${base}/whatsapp/desconectar"><button class="btn btn-secondary btn-small" type="submit">Desconectar</button></form>` : ''}
    </div>
    ${healthLinesNote(w.saude)}
    <dl class="facts">
      <div><dt>Conexão</dt><dd><span class="badge badge-${w.tom}">${w.rotulo}</span>${w.telefone ? html` ${w.telefone}` : ''}${w.detalhe ? html` ${w.detalhe}` : ''}</dd></div>
    </dl>
    <p class="small muted">A loja conecta pelo QR code em <code>/painel/whatsapp</code>.</p>
  </section>`;
}

type Fields = Record<string, string | undefined>;

/** `form` is set when the analysis was refused: the values the admin sent, shown again. */
export function systemPage(data: SystemDto, msg?: SafeHtml | '', form?: Fields): SafeHtml {
  const base = `/admin/c/${data.loja.id}/sistema`;
  const yesNo = (ok: boolean) => (ok ? html`<span class="badge badge-ok">configurado</span>` : html`<span class="badge badge-error">faltando</span>`);
  const w = data.whatsapp;
  const g = data.gasto;
  return html`<div class="page-head"><h1>Sistema</h1></div>
    ${msg ?? ''}
    <section class="card">
      <h3>Instalação no site</h3>
      <p class="small">Cole antes do <code>&lt;/body&gt;</code> em todas as páginas. O script detecta sozinho os links de WhatsApp (wa.me e api.whatsapp.com). Para mudar a mensagem padrão, adicione <code>data-message="..."</code>.</p>
      <pre class="code">${data.snippet}</pre>
    </section>

    ${w.modo === 'cloud'
      ? html`<section class="card">
          <h3>WhatsApp (Cloud API)</h3>
          <dl class="facts">
            <div><dt>URL de callback do webhook</dt><dd><code>${w.callbackUrl}</code></dd></div>
            <div><dt>Verify token (META_VERIFY_TOKEN)</dt><dd>${yesNo(w.verifyToken)}</dd></div>
            <div><dt>App secret (META_APP_SECRET)</dt><dd>${yesNo(w.appSecret)}</dd></div>
            <div><dt>Phone number ID deste cliente</dt><dd>${w.phoneNumberId ? html`<code>${w.phoneNumberId}</code>` : yesNo(false)}</dd></div>
          </dl>
          <p class="small muted">No app da Meta, assine o campo <code>messages</code> do webhook.</p>
        </section>`
      : whatsappBaileysCard(base, w)}

    <section class="card">
      <div class="contact-head">
        <h3>Gasto do Google Ads</h3>
        <form method="post" action="${base}/gasto"><button class="btn btn-secondary btn-small" type="submit"${g.podeSincronizar ? '' : ' disabled'}>Sincronizar agora</button></form>
      </div>
      <dl class="facts">
        <div><dt>Credenciais da API</dt><dd>${yesNo(g.credenciais)}</dd></div>
        <div><dt>Customer ID deste cliente</dt><dd>${g.customerId ? html`<code>${g.customerId}</code>` : yesNo(false)}</dd></div>
      </dl>
      <p class="small muted">Roda todo dia às 6h e relê os últimos 7 dias.</p>
      ${runsTable(g.execucoes)}
    </section>

    ${googleAdsForm(base, data.googleAds)}

    ${conversationCard(base, data.conversas, form)}

    <section class="card">
      <div class="contact-head">
        <h3>Backup do banco</h3>
        <form method="post" action="${base}/backup"><button class="btn btn-secondary btn-small" type="submit">Fazer backup agora</button></form>
      </div>
      <p class="small muted">Roda todo dia às 3h.</p>
      ${runsTable(data.backups)}
    </section>`;
}


function googleAdsForm(base: string, g: SystemDto['googleAds']): SafeHtml {
  const { campos: v, dicas } = g;
  return html`<section class="card">
    <h3>Configuração do Google Ads deste cliente</h3>
    <p class="small muted">Tudo o que ficar em branco usa o padrão do servidor (variáveis <code>GOOGLE_ADS_*</code> e <code>CONVERSION_NAME_*</code> do <code>.env</code>). Preencha só o que for diferente para este cliente.</p>
    <form method="post" action="${base}/google-ads" class="sale-edit">
      <div class="grid-form">
        <label>ID da conta do cliente (Customer ID)<input name="customerId" inputmode="numeric" placeholder="123-456-7890" value="${v.customerId}"></label>
        <label>ID da conta administradora (MCC)<input name="loginCustomerId" inputmode="numeric" placeholder="${dicas.loginCustomerId}" value="${v.loginCustomerId}"></label>
        <label>Developer token<input name="developerToken" type="password" autocomplete="off" placeholder="${dicas.developerToken}"></label>
        <label>OAuth client ID<input name="clientId" autocomplete="off" placeholder="${dicas.clientId}" value="${v.clientId}"></label>
        <label>OAuth client secret<input name="clientSecret" type="password" autocomplete="off" placeholder="${dicas.clientSecret}"></label>
        <label>Refresh token<input name="refreshToken" type="password" autocomplete="off" placeholder="${dicas.refreshToken}"></label>
        <label>Conversão de lead<input name="conversionNameLead" placeholder="${dicas.conversionNameLead}" value="${v.conversionNameLead}"></label>
        <label>Conversão de venda<input name="conversionNameVenda" placeholder="${dicas.conversionNameVenda}" value="${v.conversionNameVenda}"></label>
      </div>
      <p class="small muted">Os campos secretos nunca são exibidos de volta. Para gerar o refresh token deste cliente: <code>${g.comandoToken}</code>.</p>
      <div class="row">
        <button class="btn btn-primary" type="submit">Salvar</button>
        <button class="btn btn-secondary" type="submit" name="limpar" value="1" formnovalidate>Voltar ao padrão do servidor</button>
      </div>
    </form>
  </section>`;
}


function conversationCard(base: string, c: SystemDto['conversas'], sent?: Fields): SafeHtml {
  const mode = (CONVERSATION_MODES as readonly string[]).includes(sent?.modo ?? '') ? sent!.modo : c.modo;
  const sentHours = sent ? parseHours(Array.from({ length: 7 }, (_, i) => (sent[`fechado_${i}`] ? null : { start: sent[`inicio_${i}`] ?? '', end: sent[`fim_${i}`] ?? '' }))) : null;
  // The refused form comes back as typed, even when its hours do not parse.
  const rows = c.horario.map((d) =>
    sent
      ? {
          ...d,
          inicio: sent[`inicio_${d.dia}`] ?? '08:00',
          fim: sent[`fim_${d.dia}`] ?? '18:00',
          fechado: sentHours instanceof Error ? Boolean(sent[`fechado_${d.dia}`]) : sentHours![d.dia] === null,
        }
      : d,
  );
  return html`<section class="card" id="conversas">
    <h3>Análise de conversas</h3>
    <p class="small muted">Escolha quanto do atendimento desta loja é registrado. Mudar o modo vale só para as mensagens seguintes.</p>
    ${c.semChave ? html`<p class="flash flash-erro" role="alert">${c.semChave}</p>` : ''}
    <form method="post" action="${base}/conversas" class="sale-edit">
      <fieldset class="stack">
        <legend class="small">Modo</legend>
        ${c.modos.map(
          (m) => html`<label class="radio"><input type="radio" name="modo" value="${m.valor}"${m.valor === mode ? ' checked' : ''}${m.desabilitado ? ' disabled' : ''}>
            <strong>${m.nome}</strong> <span class="small muted">${m.dica}</span></label>`,
        )}
      </fieldset>
      ${c.emConteudo
        ? html`<p class="small">Guardar conversas autorizado por <strong>${c.autorizadoPor}</strong>${c.autorizadoEm ? ` em ${c.autorizadoEm}` : ''}.</p>
            <label class="check"><input type="checkbox" name="apagar" value="1"> Estou ciente: ao sair de “Conteúdo”, o texto e os áudios guardados desta loja são apagados. Horários e fichas ficam.</label>`
        : html`<label class="check"><input type="checkbox" name="aceite" value="1"${sent?.aceite ? ' checked' : ''}> A loja autorizou guardar as conversas (necessário para “Conteúdo”).</label>`}

      <h4 class="section-title">Horário comercial</h4>
      <p class="small muted">Usado em Atendimento para separar o que começou dentro e fora do horário, inclusive nas conversas já registradas.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Dia</th><th>Início</th><th>Fim</th><th>Fechado</th></tr></thead>
        <tbody>${rows.map(
          (d) => html`<tr>
            <td>${d.nome}</td>
            <td><input type="time" name="inicio_${d.dia}" value="${d.inicio}" aria-label="Início de ${d.nome}"></td>
            <td><input type="time" name="fim_${d.dia}" value="${d.fim}" aria-label="Fim de ${d.nome}"></td>
            <td><input type="checkbox" name="fechado_${d.dia}" value="1"${d.fechado ? ' checked' : ''} aria-label="${d.nome} fechado"></td>
          </tr>`,
        )}</tbody>
      </table></div>

      <h4 class="section-title">Alerta de lead sem resposta</h4>
      ${c.semAlerta.map((line) => html`<p class="small">${line}</p>`)}
      <label>Prazo do alerta (minutos do horário comercial)<input type="number" name="prazo" min="5" max="480" step="1" inputmode="numeric" value="${sent?.prazo ?? c.prazo}" required></label>
      <div class="row"><button class="btn btn-primary" type="submit">Salvar</button></div>
    </form>

    <dl class="facts">
      <div><dt>Última mensagem registrada</dt><dd>${c.ultimaMensagem}</dd></div>
      <div><dt>Áudios indisponíveis nos últimos 7 dias</dt><dd>${c.audiosIndisponiveis}</dd></div>
    </dl>
    <h4 class="section-title">Retenção</h4>
    <p class="small muted">Roda todo dia às 4h: apaga o texto e os áudios de conversas sem mensagem há 60 dias. Horários, tipos e fichas continuam.</p>
    ${runsTable(c.retencao)}
  </section>`;
}
