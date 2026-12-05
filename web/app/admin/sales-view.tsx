// @jsxRuntime automatic
'use client';
import { useState, type FormEvent } from 'react';
import type { SalesDto } from '../../../src/services/adminView.js';
import { maskMoney } from '../painel/sale-dialog.js';
import { Flash } from './flash.js';
import { useActions } from './use-actions.js';

type Sale = SalesDto['vendas'][number];
type Fields = Pick<Sale, 'valor' | 'data' | 'hora' | 'telefone'>;

export function SalesView({ data, update, reread }: { data: SalesDto; update: (next: SalesDto) => void; reread: () => void }) {
  /** What was typed and is not saved: a refusal keeps it on screen. */
  const [typed, setTyped] = useState<Record<number, Partial<Fields>>>({});
  const { busy, message, run } = useActions(reread);

  async function submit(e: FormEvent, sale: Sale) {
    e.preventDefault();
    const remove = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'excluir';
    if (remove && !window.confirm('Excluir esta venda?')) return;
    const { valor, data: day, hora, telefone } = { ...sale, ...typed[sale.id] };
    const path = `lojas/${data.loja.id}/vendas/${sale.id}`;
    const reply = await run(`${remove ? 'excluir' : 'salvar'} ${sale.id}`, remove ? `${path}/excluir` : path, remove ? {} : { valor, data: day, hora, telefone });
    if (!reply) return;
    if (reply.status === 200) setTyped(({ [sale.id]: _, ...rest }) => rest);
    // Refused or not, a rule's answer carries the list as it is now.
    if (reply.body.vendas) update({ loja: data.loja, vendas: reply.body.vendas });
  }

  return (
    <>
      <div className="page-head">
        <h1>Vendas (60 dias)</h1>
      </div>
      <Flash message={message} />
      {data.vendas.length ? (
        <div className="stack">
          {data.vendas.map((s) => {
            const field = (name: keyof Fields, format = (v: string) => v) => ({
              name,
              value: typed[s.id]?.[name] ?? s[name],
              onChange: (e: { target: { value: string } }) => {
                const value = format(e.target.value);
                setTyped((now) => ({ ...now, [s.id]: { ...now[s.id], [name]: value } }));
              },
            });
            return (
              <form key={s.id} className="card sale-edit" onSubmit={(e) => void submit(e, s)}>
                <div className="contact-head">
                  <strong>{s.titulo}</strong>
                  {s.enviada && <span className="badge badge-warn">{s.enviada}</span>}
                </div>
                {s.enviada && <p className="small muted">Alterar aqui não muda o que já está no Google Ads; corrija lá com um ajuste de conversão.</p>}
                <div className="grid-form">
                  <label>
                    Valor
                    <input {...field('valor', maskMoney)} inputMode="decimal" required />
                  </label>
                  <label>
                    Data
                    <input type="date" {...field('data')} required />
                  </label>
                  <label>
                    Hora
                    <input type="time" {...field('hora')} required />
                  </label>
                  <label>
                    Telefone do contato
                    <input {...field('telefone')} required />
                  </label>
                </div>
                <div className="row">
                  <button className="btn btn-primary btn-small" type="submit" disabled={busy.has(`salvar ${s.id}`)}>
                    Salvar
                  </button>
                  <button className="btn btn-danger btn-small" type="submit" value="excluir" disabled={busy.has(`excluir ${s.id}`)}>
                    Excluir
                  </button>
                </div>
              </form>
            );
          })}
        </div>
      ) : (
        <p className="empty">Nenhuma venda nos últimos 60 dias.</p>
      )}
    </>
  );
}
