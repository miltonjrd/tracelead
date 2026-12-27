// @jsxRuntime automatic
'use client';
import { useEffect, useState, type FormEvent } from 'react';
import type { ConversationDto, MessageBodyDto } from '../../../src/services/conversationContent.js';
import type { NoteFormDto } from '../../../src/services/conversationScreens.js';
import { Flash } from './flash.js';
import { useListHref } from './last-list.js';
import { ThreadSkeleton } from './skeleton.js';
import { setUnsaved } from './unsaved.js';
import { useActions } from './use-actions.js';
import { Select } from '../../lib/select.js';

/** The fields of the reading note by name; each objection and each criterion is a field of its own. */
type Fields = Record<string, string | boolean>;

const stored = (f: NoteFormDto): Fields => ({
  lead: f.lead,
  motivo: f.motivo === null ? '' : String(f.motivo),
  ...Object.fromEntries(f.objecoes.map((o) => [`objecao_${o.id}`, o.marcada])),
  ...Object.fromEntries(f.criterios.map((c) => [`crit_${c.id}`, c.valor])),
  bom: f.bom,
  treino: f.treino,
  obs: f.obs,
});

/** What the form sends, as the fields of today's form. */
function formBody(f: NoteFormDto, v: Fields) {
  return {
    lead: v.lead,
    ...(f.temVenda ? {} : { motivo: v.motivo }),
    objecao: f.objecoes.filter((o) => v[`objecao_${o.id}`]).map((o) => String(o.id)),
    ...Object.fromEntries(f.criterios.map((c) => [`crit_${c.id}`, v[`crit_${c.id}`]])),
    ...(v.bom ? { bom: '1' } : {}),
    ...(v.treino ? { treino: '1' } : {}),
    obs: v.obs,
  };
}

function Body({ body }: { body: MessageBodyDto }) {
  if (body.tipo === 'texto') return <p className="msg-text">{body.texto}</p>;
  if (body.tipo === 'marcador')
    return (
      <p className="msg-text">
        <em>{body.rotulo}</em>
        {body.legenda && ` ${body.legenda}`}
      </p>
    );
  if (body.tipo === 'audio')
    return (
      <>
        <audio controls preload="none" src={body.src} />
        {body.segundos !== null && (
          <>
            {' '}
            <span className="small muted">{body.segundos} s</span>
          </>
        )}
      </>
    );
  return (
    <p className="msg-text">
      <em>{body.texto}</em>
    </p>
  );
}

interface Props {
  data: ConversationDto;
  /** True while another page of messages is being read; the rest of the screen stays. */
  loading: boolean;
  patch: (change: (now: ConversationDto) => ConversationDto) => void;
  reread: () => void;
  /** The conversation is gone: leaves for the list, which says so. */
  ignored: (message: string) => void;
}

export function ConversationView({ data, loading, patch, reread, ignored }: Props) {
  /** What was typed in the note and is not saved. */
  const [typed, setTyped] = useState<Fields>({});
  const { busy, message, run } = useActions();
  const list = useListHref(data.loja.id);
  const ficha = data.ficha;
  const saved = stored(ficha);
  const values: Fields = { ...saved, ...typed };
  /** A field typed back to what is stored is not a change. */
  const dirty = Object.keys(saved).some((name) => values[name] !== saved[name]);
  useEffect(() => setUnsaved(dirty), [dirty]);
  useEffect(() => () => setUnsaved(false), []);
  const base = `/admin/c/${data.loja.id}/conversas/${data.id}`;
  const path = `lojas/${data.loja.id}/conversas/${data.id}`;

  const set = (name: string, value: string | boolean) => setTyped((now) => ({ ...now, [name]: value }));
  const radio = (name: string, value: string) => ({ type: 'radio', name, value, checked: values[name] === value, onChange: () => set(name, value) });
  const check = (name: string) => ({ type: 'checkbox', checked: values[name] === true, onChange: (e: { target: { checked: boolean } }) => set(name, e.target.checked) });
  const text = (name: string) => ({ name, value: String(values[name] ?? ''), onChange: (e: { target: { value: string } }) => set(name, e.target.value) });

  async function save(e: FormEvent) {
    e.preventDefault();
    const sent = typed;
    const reply = await run('ficha', `${path}/ficha`, formBody(ficha, values));
    if (reply?.status !== 200) return;
    patch((now) => ({ ...now, ficha: reply.body.ficha }));
    // What was changed while the answer was on its way is still not saved.
    setTyped((now) => Object.fromEntries(Object.entries(now).filter(([name, value]) => sent[name] !== value)));
  }

  async function end(action: 'limpar' | 'ignorar') {
    if (!window.confirm(data.confirmar[action])) return;
    const reply = await run(action, `${path}/${action}`, {});
    if (reply?.status !== 200) return;
    if (action === 'ignorar') ignored(reply.body.mensagem);
    else reread();
  }

  return (
    <>
      {/* The way back comes right before the name, not across the screen from it. */}
      <div className="page-head justify-start! items-center!">
        <a className="btn btn-secondary btn-small" href={list}>
          ← Conversas
        </a>
        <h1>{data.titulo}</h1>
      </div>
      <Flash message={message} />
      {!data.conteudo && (
        <p className="flash flash-erro" role="status">
          Esta loja não está em “Conteúdo”: só aparecem horários e remetentes. Ligue “Conteúdo” em <a href={`/admin/c/${data.loja.id}/sistema`}>Sistema</a> para as próximas conversas.
        </p>
      )}
      {data.apagado && (
        <p className="flash flash-ok" role="status">
          Conteúdo apagado. Os horários e os remetentes continuam.
        </p>
      )}
      <div className="conv-layout">
        <section>
          {loading ? (
            <ThreadSkeleton />
          ) : (
            <>
              {data.pagina < data.paginas && (
                <p>
                  <a className="btn btn-secondary btn-small" href={`${base}?pagina=${data.pagina + 1}`}>
                    ↑ Mensagens anteriores
                  </a>
                </p>
              )}
              <ol className="thread" aria-label="Mensagens">
                {data.mensagens.map((m) => (
                  <li key={m.id} className={`msg msg-${m.remetente}`}>
                    <div className="msg-meta">
                      {m.quem} · {m.quando}
                      {m.leitura && <span className="muted small"> · {m.leitura}</span>}
                    </div>
                    <Body body={m.corpo} />
                  </li>
                ))}
              </ol>
              {data.pagina > 1 && (
                <p>
                  <a className="btn btn-secondary btn-small" href={`${base}?pagina=${data.pagina - 1}`}>
                    ↓ Mensagens mais recentes
                  </a>
                </p>
              )}
              <p className="muted small">{data.total}</p>
            </>
          )}
        </section>
        <aside className="stack">
          <section className="card">
            <h3>Contato</h3>
            {data.contato ? (
              <dl className="facts">
                {(
                  [
                    ['Telefone', data.telefone],
                    ['Origem', data.contato.origem],
                    ['Campanha', data.contato.campanha],
                    ['Etapa do funil', data.contato.etapa],
                    ['Status', data.contato.status],
                    ['Venda', data.contato.venda],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="small muted">
                {data.telefone}
                <br />
                {data.semContato}
              </p>
            )}
          </section>
          <section className="card" id="ficha">
            <div className="contact-head">
              <h3>Ficha de leitura</h3>
              {ficha.nota && (
                <span className="badge badge-ok" title="Fez 2, Parcial 1, Não fez 0">
                  {ficha.nota}
                </span>
              )}
            </div>
            <p className="small muted">{ficha.salvaEm ? `Salva em ${ficha.salvaEm}. Pode editar quando quiser.` : 'Ainda sem ficha. Funciona mesmo sem contato e depois de o conteúdo ser apagado.'}</p>
            <form className="stack" onSubmit={save}>
              <fieldset>
                <legend className="small">Qualidade do lead</legend>
                {ficha.leads.map((l) => (
                  <label className="radio" key={l.valor}>
                    <input {...radio('lead', l.valor)} /> {l.rotulo}
                  </label>
                ))}
              </fieldset>
              {ficha.temVenda ? (
                <p className="small muted">A conversa tem venda, então não há motivo de perda.</p>
              ) : (
                <label>
                  Motivo de perda
                  <Select
                    name="motivo"
                    aria-label="Motivo de perda"
                    className="w-full"
                    value={String(values.motivo ?? '')}
                    onChange={(motivo) => set('motivo', motivo)}
                    options={[{ value: '', label: '—' }, ...ficha.motivos.map((o) => ({ value: o.id, label: o.nome }))]}
                  />
                </label>
              )}
              <fieldset>
                <legend className="small">Objeções</legend>
                {ficha.objecoes.map((o) => (
                  <label className="check" key={o.id}>
                    <input name="objecao" value={o.id} {...check(`objecao_${o.id}`)} /> {o.nome}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend className="small">Atendimento da loja</legend>
                {ficha.criterios.map((c) => (
                  <div className="criterion" key={c.id}>
                    <span>{c.nome}</span>
                    <span className="row">
                      {[{ valor: '', rotulo: '—' }, ...ficha.avaliacoes].map((r) => (
                        <label className="radio" key={r.valor}>
                          <input {...radio(`crit_${c.id}`, r.valor)} /> {r.rotulo}
                        </label>
                      ))}
                    </span>
                  </div>
                ))}
              </fieldset>
              <label className="check">
                <input name="bom" {...check('bom')} /> Bom exemplo
              </label>
              <label className="check">
                <input name="treino" {...check('treino')} /> Precisa de treinamento
              </label>
              <label>
                Observação
                <textarea rows={5} maxLength={ficha.obsMax} {...text('obs')} />
              </label>
              <div className="row">
                <button className="btn btn-primary" type="submit" disabled={busy.has('ficha')}>
                  Salvar ficha
                </button>
              </div>
            </form>
          </section>
          <section className="card">
            <h3>Encerrar análise</h3>
            <p className="small muted">Nenhuma das duas desfaz o que já foi apagado. Contato, funil, vendas e exportações não mudam.</p>
            <div className="stack">
              <button className="btn btn-secondary" type="button" disabled={busy.has('limpar')} onClick={() => void end('limpar')}>
                Limpar conversa
              </button>
            </div>
            <div className="stack">
              <button className="btn btn-danger" type="button" disabled={busy.has('ignorar')} onClick={() => void end('ignorar')}>
                Ignorar contato
              </button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

/** The address names a conversation that does not exist, or one of another store. */
export function ConversationMissing() {
  return (
    <>
      <h1>Conversa não encontrada</h1>
      <p>
        <a href="/admin">Voltar</a>
      </p>
    </>
  );
}
