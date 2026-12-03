// @jsxRuntime automatic
'use client';
import { useState, type FormEvent } from 'react';
import type { OptionsDto } from '../../../src/services/analysisView.js';
import { Flash } from './flash.js';
import { useListHref } from './last-list.js';
import { useActions } from './use-actions.js';

type Item = OptionsDto['listas'][number]['itens'][number];

export function OptionsView({ data, update, reread }: { data: OptionsDto; update: (next: OptionsDto) => void; reread: () => void }) {
  /** What was typed and is not saved, by item id or by the list of a new item. */
  const [typed, setTyped] = useState<Record<string, string | undefined>>({});
  const { busy, message, run } = useActions(reread);
  const list = useListHref(data.loja.id);

  /** `field` is emptied once saved, so that it shows what the server kept. */
  async function act(key: string, path: string, body: object = {}, field?: string | number) {
    const sent = field === undefined ? undefined : typed[field];
    const reply = await run(key, `lojas/${data.loja.id}/leituras/opcoes/${path}`, body);
    if (reply?.status !== 200) return;
    // What was changed while the answer was on its way is still not saved.
    if (field !== undefined) setTyped((now) => (now[field] === sent ? { ...now, [field]: undefined } : now));
    update(reply.body);
  }

  const type = (field: string | number) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    setTyped((now) => ({ ...now, [field]: value }));
  };

  function submit(e: FormEvent, run: () => Promise<void>) {
    e.preventDefault();
    void run();
  }

  function hide(item: Item) {
    if (item.confirmar && !window.confirm(item.confirmar)) return;
    void act(`ocultar ${item.id}`, `${item.id}/ocultar`);
  }

  return (
    <>
      <div className="page-head">
        <h1>Opções da ficha</h1>
        <a className="btn btn-secondary btn-small" href={list}>
          ← Conversas
        </a>
      </div>
      <p className="muted small">As listas valem para todas as lojas. Ocultar um item o tira das novas fichas e mantém as fichas já feitas.</p>
      <Flash message={message} />
      <div className="stack">
        {data.listas.map((list) => (
          <section className="card" key={list.tipo}>
            <h3>{list.titulo}</h3>
            <p className="small muted">{list.dica}</p>
            {list.itens.map((item) => (
              <div className="row option-row" key={item.id}>
                <form className="inline" onSubmit={(e) => submit(e, () => act(`renomear ${item.id}`, `${item.id}/renomear`, { name: typed[item.id] ?? item.nome }, item.id))}>
                  <input name="name" value={typed[item.id] ?? item.nome} onChange={type(item.id)} maxLength={80} aria-label="Nome" required className={item.oculto ? 'muted' : undefined} />
                  <button className="btn btn-secondary btn-small" type="submit" disabled={busy.has(`renomear ${item.id}`)}>
                    Renomear
                  </button>
                </form>
                {!list.fixa &&
                  (item.oculto ? (
                    <div className="inline">
                      <span className="badge">Oculto</span>
                      <button className="btn btn-secondary btn-small" type="button" disabled={busy.has(`mostrar ${item.id}`)} onClick={() => void act(`mostrar ${item.id}`, `${item.id}/mostrar`)}>
                        Mostrar de novo
                      </button>
                    </div>
                  ) : (
                    <div className="inline">
                      <button className="btn btn-secondary btn-small" type="button" disabled={busy.has(`ocultar ${item.id}`)} onClick={() => hide(item)}>
                        Ocultar
                      </button>
                    </div>
                  ))}
                <span className="small muted">{item.uso}</span>
              </div>
            ))}
            {!list.fixa && (
              <form
                className="row"
                onSubmit={(e) => submit(e, () => act(`novo ${list.tipo}`, 'novo', { kind: list.tipo, name: typed[list.tipo] ?? '' }, list.tipo))}
              >
                <input name="name" value={typed[list.tipo] ?? ''} onChange={type(list.tipo)} placeholder="Novo item" maxLength={80} aria-label="Novo item" required />
                <button className="btn btn-primary btn-small" type="submit" disabled={busy.has(`novo ${list.tipo}`)}>
                  Adicionar
                </button>
              </form>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
