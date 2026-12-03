import { ORIGENS, type Client } from '../db/schema.js';
import { formatMoney, formatPhone } from '../lib/format.js';
import { html, type SafeHtml } from '../lib/html.js';
import { formatDateBr, localDateTime } from '../lib/time.js';
import { SITUATIONS, type ConversationRow } from '../services/conversationList.js';
import type { ListForm } from '../services/conversationScreens.js';
import type { ConversationDetail, DetailMessage } from '../services/conversationView.js';
import { LEAD_QUALITIES, type OptionKind, type Rating, type ReadingOption } from '../db/schema.js';
import { OBSERVATION_MAX, type NoteView } from '../services/readingNotes.js';
import { formatScore } from '../services/readingScore.js';
import { BUCKETS, type Bucket } from '../services/attendance.js';
import { CONFIRMATIONS, KIND_LABEL, ORIGEM_LABEL, QUALITY_LABEL, RATING_LABEL, SITUATION_LABEL, STATUS_LABEL } from './labels.js';

export const BUCKET_LABEL: Record<Bucket, string> = {
  ate5: 'Até 5 min',
  ate30: '5 a 30 min',
  ate2h: '30 min a 2 h',
  mais2h: 'Mais de 2 h',
  sem: 'Sem resposta',
};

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
            <button class="btn btn-secondary" type="submit" data-confirm="${CONFIRMATIONS.limpar}">Limpar conversa</button>
          </form>
          <form method="post" action="${base}/${d.id}/ignorar" class="stack">
            <button class="btn btn-danger" type="submit" data-confirm="${CONFIRMATIONS.ignorar}">Ignorar contato</button>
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
