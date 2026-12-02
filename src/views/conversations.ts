import { ORIGENS, type Client } from '../db/schema.js';
import { formatMoney, formatPhone } from '../lib/format.js';
import { html, type SafeHtml } from '../lib/html.js';
import { formatDateBr, localDateTime } from '../lib/time.js';
import { SITUATIONS, type ConversationFilters, type ConversationRow, type Situation } from '../services/conversationList.js';
import type { ConversationDetail, DetailMessage } from '../services/conversationView.js';
import { LEAD_QUALITIES, type OptionKind, type Rating, type ReadingOption } from '../db/schema.js';
import { OBSERVATION_MAX, type NoteView } from '../services/readingNotes.js';
import { FEW_NOTES, type ReadingReport } from '../services/readingReport.js';
import { formatScore } from '../services/readingScore.js';
import { BUCKETS, type AttendanceReport, type Bucket, type BucketCounts } from '../services/attendance.js';
import { ORIGEM_LABEL, STATUS_LABEL } from './labels.js';

export const BUCKET_LABEL: Record<Bucket, string> = {
  ate5: 'Até 5 min',
  ate30: '5 a 30 min',
  ate2h: '30 min a 2 h',
  mais2h: 'Mais de 2 h',
  sem: 'Sem resposta',
};

export interface Period {
  de: string;
  ate: string;
  /** Which shortcut matches the period, if any. */
  atalho: 'ontem' | '7' | '30' | null;
}

/** "21 min", "1 h 05 min", "2 d 3 h": a time span for people, not for the database. */
export function formatSpan(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${String(min % 60).padStart(2, '0')} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Share of the conversations in a band, whole percent. */
export const bandShare = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : '—');

export function bandsTable(counts: BucketCounts, total: number): SafeHtml {
  return html`<div class="table-wrap"><table>
    <thead><tr><th>Primeira resposta</th><th class="num">Conversas</th><th class="num">%</th></tr></thead>
    <tbody>${BUCKETS.map(
      (b) => html`<tr><td>${BUCKET_LABEL[b]}</td><td class="num">${counts[b]}</td><td class="num">${bandShare(counts[b], total)}</td></tr>`,
    )}</tbody>
  </table></div>`;
}

function crossTable(title: string, firstCol: string, rows: [string, BucketCounts][]): SafeHtml {
  if (rows.length === 0) return html``;
  return html`<h3 class="section-title">${title}</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>${firstCol}</th>${BUCKETS.map((b) => html`<th class="num">${BUCKET_LABEL[b]}</th>`)}</tr></thead>
      <tbody>${rows.map(([name, c]) => html`<tr><td>${name}</td>${BUCKETS.map((b) => html`<td class="num">${c[b]}</td>`)}</tr>`)}</tbody>
    </table></div>`;
}

/** Title, the Ontem / 7 dias / 30 dias shortcuts and the De / Até form, shared by the screens that work on a period. */
function periodHead(title: string, base: string, period: Period, error?: SafeHtml | ''): SafeHtml {
  const shortcut = (key: NonNullable<Period['atalho']>, label: string) =>
    html`<a class="${period.atalho === key ? 'active' : ''}" href="${base}?atalho=${key}">${label}</a>`;
  return html`<div class="page-head">
      <h1>${title}</h1>
      <div class="segmented">${shortcut('ontem', 'Ontem')}${shortcut('7', '7 dias')}${shortcut('30', '30 dias')}</div>
    </div>
    ${error ?? ''}
    <form method="get" action="${base}" class="row period-form">
      <label>De<input type="date" name="de" value="${period.de}" required></label>
      <label>Até<input type="date" name="ate" value="${period.ate}" required></label>
      <button class="btn btn-secondary" type="submit">Ver</button>
    </form>`;
}

export function attendancePage(r: AttendanceReport, client: Client, period: Period, error?: SafeHtml | ''): SafeHtml {
  const base = `/admin/c/${client.id}/atendimento`;
  const head = periodHead('Atendimento', base, period, error);

  if (client.conversationMode === 'off') {
    return html`${head}
      <p class="empty">O registro de conversas está desligado para esta loja. Para ver o atendimento, ligue “Só horários” em
        <a href="/admin/c/${client.id}/sistema">Sistema</a>. Só vale para as mensagens a partir daí.</p>`;
  }
  const since = r.since ? html`<p class="muted small">Há mensagens registradas desde ${formatDateBr(localDay(r.since, client))}.</p>` : html`<p class="muted small">Ainda não há mensagens registradas.</p>`;
  if (r.total + r.waiting === 0) {
    return html`${head}<p class="empty">Nenhuma conversa com mensagem do cliente neste período.</p>${since}`;
  }

  const crossOrigin = Object.entries(r.origin).map(([o, c]) => [ORIGEM_LABEL[o as keyof typeof ORIGEM_LABEL], c] as [string, BucketCounts]);
  const crossCampaign = Object.entries(r.campaign).sort(([a], [b]) => a.localeCompare(b, 'pt-BR'));
  const outcomeRows = BUCKETS.filter((b) => r.buckets[b] > 0);
  const hasCross = r.total - r.withoutContact > 0;

  return html`${head}${since}
    <div class="tiles">
      <div class="tile"><span class="tile-label">Conversas</span><span class="tile-value">${r.total}</span></div>
      <div class="tile"><span class="tile-label">Mediana da primeira resposta</span><span class="tile-value">${r.medianMs === null ? '—' : formatSpan(r.medianMs)}</span></div>
      <div class="tile"><span class="tile-label">Sem resposta</span><span class="tile-value">${r.buckets.sem}</span></div>
      <div class="tile"><span class="tile-label">Conversas com follow-up</span><span class="tile-value">${r.followUp.conversations}</span></div>
    </div>
    ${r.waiting ? html`<p class="muted small">${r.waiting} conversa${r.waiting > 1 ? 's' : ''} ainda dentro das primeiras 24 h, sem resposta: não entram nas faixas.</p>` : ''}

    <h2 class="section-title">Tempo da primeira resposta</h2>
    ${bandsTable(r.buckets, r.total)}
    <p class="muted small">Sem resposta = a loja não mandou nenhuma mensagem até 24 h depois da primeira do cliente.</p>

    <div class="two-col">
      <div><h3 class="section-title">Começaram no horário comercial (${r.withinHours.total})</h3>${bandsTable(r.withinHours.buckets, r.withinHours.total)}</div>
      <div><h3 class="section-title">Começaram fora do horário (${r.outsideHours.total})</h3>${bandsTable(r.outsideHours.buckets, r.outsideHours.total)}</div>
    </div>
    <p class="muted small">O horário comercial é o configurado em <a href="/admin/c/${client.id}/sistema">Sistema</a>.</p>

    <h2 class="section-title">Paradas e follow-up</h2>
    <dl class="facts">
      <div><dt>Paradas há mais de 24 h com a última palavra da loja</dt><dd>${r.stalled.loja}</dd></div>
      <div><dt>Paradas há mais de 24 h com a última palavra do cliente</dt><dd>${r.stalled.cliente}</dd></div>
      <div><dt>Follow-ups (mensagens da loja 24 h ou mais depois da última do cliente)</dt><dd>${r.followUp.messages}</dd></div>
      <div><dt>Conversas com pelo menos um follow-up</dt><dd>${r.followUp.conversations}</dd></div>
    </dl>

    <h2 class="section-title">Resposta e resultado</h2>
    ${hasCross
      ? html`<div class="table-wrap"><table>
            <thead><tr><th>Primeira resposta</th><th class="num">${STATUS_LABEL.vendeu}</th><th class="num">${STATUS_LABEL.nao_comprou}</th><th class="num">${STATUS_LABEL.aberto}</th></tr></thead>
            <tbody>${outcomeRows.map(
              (b) => html`<tr><td>${BUCKET_LABEL[b]}</td><td class="num">${r.outcome[b].vendeu}</td><td class="num">${r.outcome[b].nao_comprou}</td><td class="num">${r.outcome[b].aberto}</td></tr>`,
            )}</tbody>
          </table></div>
          ${crossTable('Por origem', 'Origem', crossOrigin)}
          ${crossTable('Por campanha', 'Campanha', crossCampaign)}`
      : html`<p class="empty">Nenhuma conversa deste período está ligada a um contato.</p>`}
    ${r.withoutContact ? html`<p class="muted small">${r.withoutContact} conversa${r.withoutContact > 1 ? 's' : ''} iniciada${r.withoutContact > 1 ? 's' : ''} pela loja, sem contato: contam nas faixas e ficam fora do resultado e da origem.</p>` : ''}`;
}

function localDay(ts: number, client: Client): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: client.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ts);
}

export const SITUATION_LABEL: Record<Situation, string> = {
  sem_resposta: 'Sem resposta da loja',
  lenta: 'Primeira resposta acima de 30 min',
  parada: 'Parada há mais de 24 h',
  followup: 'Com follow-up',
};

const QUALITY_LABEL = { bom: 'Lead bom', medio: 'Lead médio', ruim: 'Lead ruim' } as const;

/** What the list form sent, as the form shows it again (dates are ISO days, the rest are the raw values). */
export interface ListForm {
  de: string;
  ate: string;
  origem: string;
  resultado: string;
  situacao: string;
  ficha: string;
  q: string;
  n: number;
}

function dateTimeShort(ts: number, client: Client): string {
  const [d, t] = localDateTime(ts, client.timezone).split(' ');
  return `${formatDateBr(d!)} ${t!.slice(0, 5)}`;
}

function options(current: string, list: [string, string][]): SafeHtml {
  return html`<option value="">Todos</option>${list.map(([v, l]) => html`<option value="${v}"${v === current ? ' selected' : ''}>${l}</option>`)}`;
}

function conversationTable(rows: ConversationRow[], client: Client): SafeHtml {
  return html`<div class="table-wrap"><table>
    <thead><tr><th>Contato</th><th>Origem</th><th>Resultado</th><th>Ficha</th><th>Última mensagem</th><th>Falou por último</th></tr></thead>
    <tbody>${rows.map(
      (r) => html`<tr>
        <td><a href="/admin/c/${client.id}/conversas/${r.id}">${r.name ?? formatPhone(r.phone)}</a>${r.name ? html`<br><span class="small muted">${formatPhone(r.phone)}</span>` : ''}</td>
        <td>${r.origem ? ORIGEM_LABEL[r.origem] : html`<span class="muted">sem contato</span>`}${r.campanha ? html`<br><span class="small muted">${r.campanha}</span>` : ''}</td>
        <td>${r.status ? STATUS_LABEL[r.status] : '—'}</td>
        <td>${r.hasNote ? html`${r.leadQuality ? QUALITY_LABEL[r.leadQuality] : 'Ficha'}${r.score ? html`<br><span class="small muted">${formatScore(r.score)}</span>` : ''}` : html`<span class="muted">sem ficha</span>`}</td>
        <td>${dateTimeShort(r.lastMessageAt, client)}</td>
        <td>${r.lastSender === 'loja' ? 'Loja' : 'Cliente'}</td>
      </tr>`,
    )}</tbody>
  </table></div>`;
}

export function conversationsPage(opts: {
  client: Client;
  form: ListForm;
  rows: ConversationRow[];
  total: number;
  page: number;
  pages: number;
  drawn: boolean;
  msg?: SafeHtml | '';
}): SafeHtml {
  const { client, form, rows } = opts;
  const base = `/admin/c/${client.id}/conversas`;
  const content = client.conversationMode === 'content';
  const query = (page: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ de: form.de, ate: form.ate, origem: form.origem, resultado: form.resultado, situacao: form.situacao, ficha: form.ficha, q: form.q })) if (v) p.set(k, v);
    p.set('pagina', String(page));
    return `${base}?${p.toString()}`;
  };
  return html`<div class="page-head"><h1>Conversas</h1><a class="btn btn-secondary btn-small" href="/admin/c/${client.id}/leituras/opcoes">Opções da ficha</a></div>
    ${opts.msg ?? ''}
    ${content
      ? ''
      : html`<p class="flash flash-erro" role="status">Esta loja não está em “Conteúdo”: as conversas mostram só horários e remetentes. Para ler o texto e ouvir os áudios, ligue “Conteúdo” em <a href="/admin/c/${client.id}/sistema">Sistema</a>.</p>`}
    <form method="get" action="${base}" class="card stack">
      <div class="grid-form">
        <label>Buscar telefone ou nome<input name="q" value="${form.q}" autocomplete="off"></label>
        <label>Última mensagem de<input type="date" name="de" value="${form.de}"></label>
        <label>até<input type="date" name="ate" value="${form.ate}"></label>
        <label>Origem<select name="origem">${options(form.origem, ORIGENS.map((o) => [o, ORIGEM_LABEL[o]]))}</select></label>
        <label>Resultado<select name="resultado">${options(form.resultado, [['aberto', STATUS_LABEL.aberto], ['vendeu', STATUS_LABEL.vendeu], ['nao_comprou', STATUS_LABEL.nao_comprou]])}</select></label>
        <label>Situação<select name="situacao">${options(form.situacao, SITUATIONS.map((s) => [s, SITUATION_LABEL[s]]))}</select></label>
        <label>Ficha<select name="ficha">${options(form.ficha, [['sem', 'Sem ficha'], ['com', 'Com ficha']])}</select></label>
      </div>
      <div class="row">
        <button class="btn btn-primary" type="submit">Filtrar</button>
        <a class="btn btn-secondary" href="${base}">Limpar filtros</a>
        <label class="inline-field">Sortear <input type="number" name="n" min="1" max="50" value="${form.n}" aria-label="Quantas conversas sortear"> conversas sem ficha</label>
        <button class="btn btn-secondary" type="submit" name="acao" value="sortear">Sortear conversas</button>
      </div>
    </form>

    ${opts.drawn ? html`<h2 class="section-title">${rows.length} conversa${rows.length === 1 ? '' : 's'} sorteada${rows.length === 1 ? '' : 's'} sem ficha</h2>` : html`<p class="muted small">${opts.total} conversa${opts.total === 1 ? '' : 's'}, da mais recente para a mais antiga.</p>`}
    ${rows.length
      ? conversationTable(rows, client)
      : html`<p class="empty">${opts.drawn ? 'Nenhuma conversa sem ficha neste filtro para sortear.' : 'Nenhuma conversa com estes filtros.'}</p>`}
    ${!opts.drawn && opts.pages > 1
      ? html`<div class="week-nav">
          ${opts.page > 1 ? html`<a class="btn btn-secondary btn-small" href="${query(opts.page - 1)}">← Anterior</a>` : ''}
          <span class="muted small">Página ${opts.page} de ${opts.pages}</span>
          ${opts.page < opts.pages ? html`<a class="btn btn-secondary btn-small" href="${query(opts.page + 1)}">Próxima →</a>` : ''}
        </div>`
      : ''}`;
}

const KIND_LABEL = { texto: 'Texto', audio: 'Áudio', imagem: 'Imagem', video: 'Vídeo', documento: 'Documento', figurinha: 'Figurinha', outro: 'Mensagem' } as const;

function messageBody(m: DetailMessage, base: string, conversationId: number): SafeHtml {
  const b = m.body;
  switch (b.type) {
    case 'texto':
      return html`<p class="msg-text">${b.text}</p>`;
    case 'marcador':
      return html`<p class="msg-text"><em>[${KIND_LABEL[b.kind]}]</em>${b.caption ? html` ${b.caption}` : ''}</p>`;
    case 'audio':
      return b.playable
        ? html`<audio controls preload="none" src="${base}/${conversationId}/audio/${m.id}"></audio>${b.seconds ? html` <span class="small muted">${b.seconds} s</span>` : ''}`
        : html`<p class="msg-text"><em>[Áudio${b.seconds ? `, ${b.seconds} s` : ''}]</em></p>`;
    case 'ilegivel':
      return html`<p class="msg-text"><em>Conteúdo ilegível</em></p>`;
    case 'apagado':
      return html`<p class="msg-text"><em>Conteúdo apagado</em></p>`;
    case 'revogado':
      return html`<p class="msg-text"><em>${b.text}</em></p>`;
    case 'indisponivel':
      return html`<p class="msg-text"><em>Conteúdo indisponível</em></p>`;
    case 'sem_texto':
      return html`<p class="msg-text"><em>[Texto não guardado]</em></p>`;
  }
}

export interface ReadingFormData {
  note: NoteView | null;
  motivos: ReadingOption[];
  objecoes: ReadingOption[];
  criterios: ReadingOption[];
  /** The contact has a sale: the loss reason is left out. */
  hasSale: boolean;
}

const RATING_LABEL: Record<Rating, string> = { fez: 'Fez', parcial: 'Parcial', nao_fez: 'Não fez', na: 'Não se aplica' };

function readingForm(client: Client, conversationId: number, f: ReadingFormData): SafeHtml {
  const n = f.note;
  // A hidden item is offered only on the note that already has it.
  const offer = (list: ReadingOption[], used: (id: number) => boolean) => list.filter((o) => !o.hidden || used(o.id));
  const motivos = offer(f.motivos, (id) => n?.lossReasonId === id);
  const objecoes = offer(f.objecoes, (id) => n?.objectionIds.includes(id) ?? false);
  return html`<section class="card" id="ficha">
    <div class="contact-head">
      <h3>Ficha de leitura</h3>
      ${n && n.score.max > 0 ? html`<span class="badge badge-ok" title="Fez 2, Parcial 1, Não fez 0">Nota ${n.score.points}/${n.score.max}</span>` : ''}
    </div>
    ${n ? html`<p class="small muted">Salva em ${dateTimeShort(n.updatedAt, client)}. Pode editar quando quiser.</p>` : html`<p class="small muted">Ainda sem ficha. Funciona mesmo sem contato e depois de o conteúdo ser apagado.</p>`}
    <form method="post" action="/admin/c/${client.id}/conversas/${conversationId}/ficha" class="stack">
      <fieldset>
        <legend class="small">Qualidade do lead</legend>
        <label class="radio"><input type="radio" name="lead" value=""${!n?.leadQuality ? ' checked' : ''}> Não avaliado</label>
        ${LEAD_QUALITIES.map((q) => html`<label class="radio"><input type="radio" name="lead" value="${q}"${n?.leadQuality === q ? ' checked' : ''}> ${q === 'medio' ? 'Médio' : q === 'bom' ? 'Bom' : 'Ruim'}</label>`)}
      </fieldset>
      ${f.hasSale
        ? html`<p class="small muted">A conversa tem venda, então não há motivo de perda.</p>`
        : html`<label>Motivo de perda<select name="motivo"><option value="">—</option>${motivos.map((o) => html`<option value="${o.id}"${n?.lossReasonId === o.id ? ' selected' : ''}>${o.name}${o.hidden ? ' (oculto)' : ''}</option>`)}</select></label>`}
      <fieldset>
        <legend class="small">Objeções</legend>
        ${objecoes.map((o) => html`<label class="check"><input type="checkbox" name="objecao" value="${o.id}"${n?.objectionIds.includes(o.id) ? ' checked' : ''}> ${o.name}${o.hidden ? ' (oculto)' : ''}</label>`)}
      </fieldset>
      <fieldset>
        <legend class="small">Atendimento da loja</legend>
        ${f.criterios.map(
          (c) => html`<div class="criterion"><span>${c.name}</span>
            <span class="row">
              <label class="radio"><input type="radio" name="crit_${c.id}" value=""${!n?.criteria[c.id] ? ' checked' : ''}> —</label>
              ${(Object.keys(RATING_LABEL) as Rating[]).map((r) => html`<label class="radio"><input type="radio" name="crit_${c.id}" value="${r}"${n?.criteria[c.id] === r ? ' checked' : ''}> ${RATING_LABEL[r]}</label>`)}
            </span></div>`,
        )}
      </fieldset>
      <label class="check"><input type="checkbox" name="bom" value="1"${n?.goodExample ? ' checked' : ''}> Bom exemplo</label>
      <label class="check"><input type="checkbox" name="treino" value="1"${n?.needsTraining ? ' checked' : ''}> Precisa de treinamento</label>
      <label>Observação<textarea name="obs" rows="5" maxlength="${OBSERVATION_MAX}">${n?.observation ?? ''}</textarea></label>
      <div class="row"><button class="btn btn-primary" type="submit">Salvar ficha</button></div>
    </form>
  </section>`;
}

export function conversationPage(opts: { client: Client; detail: ConversationDetail; ficha?: ReadingFormData; extra?: SafeHtml | ''; msg?: SafeHtml | '' }): SafeHtml {
  const { client, detail: d } = opts;
  const base = `/admin/c/${client.id}/conversas`;
  const content = client.conversationMode === 'content';
  const c = d.contact;
  return html`<div class="page-head"><h1>${c?.name ?? formatPhone(d.phone)}</h1><a class="btn btn-secondary btn-small" href="${base}">← Conversas</a></div>
    ${opts.msg ?? ''}
    ${content ? '' : html`<p class="flash flash-erro" role="status">Esta loja não está em “Conteúdo”: só aparecem horários e remetentes. Ligue “Conteúdo” em <a href="/admin/c/${client.id}/sistema">Sistema</a> para as próximas conversas.</p>`}
    ${d.contentCleared ? html`<p class="flash flash-ok" role="status">Conteúdo apagado. Os horários e os remetentes continuam.</p>` : ''}
    <div class="conv-layout">
      <section>
        ${d.page < d.pages ? html`<p><a class="btn btn-secondary btn-small" href="${base}/${d.id}?pagina=${d.page + 1}">↑ Mensagens anteriores</a></p>` : ''}
        <ol class="thread" aria-label="Mensagens">${d.messages.map(
          (m) => html`<li class="msg msg-${m.sender}">
            <div class="msg-meta">${m.sender === 'loja' ? 'Loja' : 'Cliente'} · ${dateTimeShort(m.sentAt, client)}</div>
            ${messageBody(m, base, d.id)}
          </li>`,
        )}</ol>
        ${d.page > 1 ? html`<p><a class="btn btn-secondary btn-small" href="${base}/${d.id}?pagina=${d.page - 1}">↓ Mensagens mais recentes</a></p>` : ''}
        <p class="muted small">${d.total} mensagen${d.total === 1 ? '' : 's'} registrada${d.total === 1 ? '' : 's'}. Página ${d.page} de ${d.pages}.</p>
      </section>
      <aside class="stack">
        <section class="card">
          <h3>Contato</h3>
          ${c
            ? html`<dl class="facts">
                <div><dt>Telefone</dt><dd>${formatPhone(d.phone)}</dd></div>
                <div><dt>Origem</dt><dd>${ORIGEM_LABEL[c.origem]}</dd></div>
                <div><dt>Campanha</dt><dd>${c.campanha ?? '—'}</dd></div>
                <div><dt>Etapa do funil</dt><dd>${c.stage ?? '—'}</dd></div>
                <div><dt>Status</dt><dd>${STATUS_LABEL[c.status]}</dd></div>
                <div><dt>Venda</dt><dd>${c.saleCents !== null ? formatMoney(c.saleCents, client.currency) : '—'}</dd></div>
              </dl>`
            : html`<p class="small muted">${formatPhone(d.phone)}<br>Sem contato: ${d.startedBy === 'loja' ? 'a loja chamou e o número não virou lead.' : 'ainda não há contato para este número.'}</p>`}
        </section>
        ${opts.ficha ? readingForm(client, d.id, opts.ficha) : ''}
        <section class="card">
          <h3>Encerrar análise</h3>
          <p class="small muted">Nenhuma das duas desfaz o que já foi apagado. Contato, funil, vendas e exportações não mudam.</p>
          <form method="post" action="${base}/${d.id}/limpar" class="stack">
            <button class="btn btn-secondary" type="submit" data-confirm="Limpar esta conversa? O texto e os áudios são apagados agora e as próximas mensagens deste número não serão mais registradas. Horários e ficha ficam. Isto não pode ser desfeito.">Limpar conversa</button>
          </form>
          <form method="post" action="${base}/${d.id}/ignorar" class="stack">
            <button class="btn btn-danger" type="submit" data-confirm="Ignorar este contato? Texto, áudios, horários e ficha desta conversa são apagados e as próximas mensagens deste número não serão mais registradas. Isto não pode ser desfeito.">Ignorar contato</button>
          </form>
        </section>
        ${opts.extra ?? ''}
      </aside>
    </div>`;
}

const OPTION_TITLE: Record<OptionKind, { title: string; hint: string }> = {
  motivo: { title: 'Motivos de perda', hint: 'Escolha única na ficha. Não aparece quando a conversa tem venda.' },
  objecao: { title: 'Objeções', hint: 'Várias por ficha.' },
  criterio: { title: 'Critérios de atendimento', hint: 'São seis e fixos: só dá para renomear. Cada um vale Fez 2, Parcial 1, Não fez 0.' },
};

export function readingOptionsPage(opts: { client: Client; options: Record<OptionKind, ReadingOption[]>; usage: Map<number, number>; msg?: SafeHtml | '' }): SafeHtml {
  const base = `/admin/c/${opts.client.id}/leituras/opcoes`;
  const card = (kind: OptionKind) => html`<section class="card">
    <h3>${OPTION_TITLE[kind].title}</h3>
    <p class="small muted">${OPTION_TITLE[kind].hint}</p>
    ${opts.options[kind].map((o) => {
      const used = opts.usage.get(o.id) ?? 0;
      return html`<div class="row option-row">
        <form method="post" action="${base}/${o.id}/renomear" class="inline">
          <input name="name" value="${o.name}" maxlength="80" aria-label="Nome" required${o.hidden ? html` class="muted"` : ''}>
          <button class="btn btn-secondary btn-small" type="submit">Renomear</button>
        </form>
        ${kind === 'criterio'
          ? ''
          : o.hidden
            ? html`<form method="post" action="${base}/${o.id}/mostrar" class="inline"><span class="badge">Oculto</span><button class="btn btn-secondary btn-small" type="submit">Mostrar de novo</button></form>`
            : html`<form method="post" action="${base}/${o.id}/ocultar" class="inline"><button class="btn btn-secondary btn-small" type="submit"${used ? html` data-confirm="Este item está em ${used} ficha${used > 1 ? 's' : ''}. Ocultar tira o item das novas fichas; as fichas já feitas continuam com ele."` : ''}>Ocultar</button></form>`}
        <span class="small muted">${used ? `Em ${used} ficha${used > 1 ? 's' : ''}` : 'Sem uso'}</span>
      </div>`;
    })}
    ${kind === 'criterio'
      ? ''
      : html`<form method="post" action="${base}/novo" class="row">
          <input type="hidden" name="kind" value="${kind}">
          <input name="name" placeholder="Novo item" maxlength="80" aria-label="Novo item" required>
          <button class="btn btn-primary btn-small" type="submit">Adicionar</button>
        </form>`}
  </section>`;
  return html`<div class="page-head"><h1>Opções da ficha</h1><a class="btn btn-secondary btn-small" href="/admin/c/${opts.client.id}/conversas">← Conversas</a></div>
    <p class="muted small">As listas valem para todas as lojas. Ocultar um item o tira das novas fichas e mantém as fichas já feitas.</p>
    ${opts.msg ?? ''}
    <div class="stack">${card('motivo')}${card('objecao')}${card('criterio')}</div>`;
}

const pctText = (v: number | null) => (v === null ? '—' : `${Math.round(v)}%`);
const share = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '—');

export function readingsPage(r: ReadingReport, client: Client, period: Period, error?: SafeHtml | ''): SafeHtml {
  const base = `/admin/c/${client.id}/leituras`;
  const head = periodHead('Leituras', base, period, error);
  const optionsLink = html`<a href="/admin/c/${client.id}/leituras/opcoes">Opções da ficha</a>`;
  if (r.notes === 0) {
    return html`${head}<p class="empty">Nenhuma ficha salva neste período. Leia uma conversa em <a href="/admin/c/${client.id}/conversas">Conversas</a> e salve a ficha.</p>
      <p class="muted small">Edite os motivos, as objeções e os critérios em ${optionsLink}.</p>`;
  }
  const countTable = (title: string, rows: { name: string; count: number }[], empty: string) =>
    html`<h3 class="section-title">${title}</h3>${rows.length
      ? html`<div class="table-wrap"><table><thead><tr><th>${title === 'Motivos de perda' ? 'Motivo' : 'Objeção'}</th><th class="num">Fichas</th></tr></thead>
          <tbody>${rows.map((x) => html`<tr><td>${x.name}</td><td class="num">${x.count}</td></tr>`)}</tbody></table></div>`
      : html`<p class="empty">${empty}</p>`}`;
  const qualityRows: ['bom' | 'medio' | 'ruim' | 'sem', string][] = [['bom', 'Lead bom'], ['medio', 'Lead médio'], ['ruim', 'Lead ruim'], ['sem', 'Sem avaliação']];
  return html`${head}
    ${r.few ? html`<p class="flash flash-erro" role="status">Poucas fichas neste período (${r.notes}, menos de ${FEW_NOTES}): os números abaixo são pistas, não conclusões.</p>` : ''}
    <div class="tiles">
      <div class="tile"><span class="tile-label">Conversas com ficha</span><span class="tile-value">${r.notes}</span></div>
      <div class="tile"><span class="tile-label">Nota média</span><span class="tile-value">${pctText(r.avgPct)}</span></div>
      <div class="tile"><span class="tile-label">Nota média de quem comprou</span><span class="tile-value">${pctText(r.avgSold)}</span></div>
      <div class="tile"><span class="tile-label">Nota média de quem não comprou</span><span class="tile-value">${pctText(r.avgNotSold)}</span></div>
    </div>
    <p class="muted small">Contam as fichas salvas no período. A nota é a parcela dos pontos possíveis (Fez 2, Parcial 1, Não fez 0; “Não se aplica” fica fora). Edite as listas em ${optionsLink}.</p>

    ${countTable('Motivos de perda', r.motivos, 'Nenhum motivo de perda marcado.')}
    ${countTable('Objeções', r.objecoes, 'Nenhuma objeção marcada.')}

    <h3 class="section-title">Critérios de atendimento</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>Critério</th><th class="num">Fez</th><th class="num">Parcial</th><th class="num">Não fez</th><th class="num">Avaliadas</th></tr></thead>
      <tbody>${r.criteria.map(
        (c) => html`<tr${r.worst?.id === c.id ? html` class="highlight"` : ''}><td>${c.name}${r.worst?.id === c.id ? html` <span class="badge badge-warn">mais “não fez”</span>` : ''}</td>
          <td class="num">${share(c.fez, c.rated)}</td><td class="num">${share(c.parcial, c.rated)}</td><td class="num">${share(c.naoFez, c.rated)}</td><td class="num">${c.rated}</td></tr>`,
      )}</tbody>
    </table></div>
    ${r.worst ? html`<p class="muted small">O critério com mais “não fez” é <strong>${r.worst.name}</strong>: ${r.worst.naoFez} de ${r.worst.rated} fichas.</p>` : html`<p class="muted small">Nenhum critério foi marcado como “não fez”.</p>`}

    <h3 class="section-title">Qualidade do lead e resultado</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>Qualidade</th><th class="num">${STATUS_LABEL.vendeu}</th><th class="num">${STATUS_LABEL.nao_comprou}</th><th class="num">${STATUS_LABEL.aberto}</th></tr></thead>
      <tbody>${qualityRows.map(([k, label]) => html`<tr><td>${label}</td><td class="num">${r.quality[k].vendeu}</td><td class="num">${r.quality[k].nao_comprou}</td><td class="num">${r.quality[k].aberto}</td></tr>`)}</tbody>
    </table></div>
    ${r.withoutContact ? html`<p class="muted small">${r.withoutContact} ficha${r.withoutContact > 1 ? 's' : ''} de conversa sem contato: fora desta tabela.</p>` : ''}

    <h3 class="section-title">Nota média por tempo da primeira resposta</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>Primeira resposta</th><th class="num">Fichas</th><th class="num">Nota média</th></tr></thead>
      <tbody>${BUCKETS.map((b) => html`<tr><td>${BUCKET_LABEL[b]}</td><td class="num">${r.byBucket[b].notes}</td><td class="num">${pctText(r.byBucket[b].avgPct)}</td></tr>`)}</tbody>
    </table></div>`;
}
