import { type Client } from '../db/schema.js';
import { formatMoney, formatPhone } from '../lib/format.js';
import { html, type SafeHtml } from '../lib/html.js';
import { formatDateBr, localDateTime } from '../lib/time.js';
import type { ConversationDetail, DetailMessage } from '../services/conversationView.js';
import { LEAD_QUALITIES, type Rating, type ReadingOption } from '../db/schema.js';
import { OBSERVATION_MAX, type NoteView } from '../services/readingNotes.js';
import { BUCKETS, type Bucket } from '../services/attendance.js';
import { CONFIRMATIONS, KIND_LABEL, ORIGEM_LABEL, RATING_LABEL, STATUS_LABEL } from './labels.js';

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
