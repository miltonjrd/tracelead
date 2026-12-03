// @jsxRuntime automatic
'use client';
import { useState } from 'react';
import type { StoresDto } from '../../../src/services/adminView.js';
import { NETWORK_ERROR } from '../painel/use-contacts.js';
import { Flash, type Message } from './flash.js';
import { send } from './send.js';

export function StoresView({ data, update }: { data: StoresDto; update: (next: StoresDto) => void }) {
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const [message, setMessage] = useState<Message | null>(null);

  async function toggle(id: number, ativa: boolean) {
    setBusy((now) => new Set(now).add(id));
    setMessage(null);
    const reply = await send(`lojas/${id}/${ativa ? 'desativar' : 'ativar'}`);
    if (!reply) return;
    // A 502 was stored before the worker failed: its list is the one to show.
    if (reply.body.lojas) update(reply.body as StoresDto);
    if (reply.status !== 200) setMessage({ kind: 'erro', text: NETWORK_ERROR });
    setBusy((now) => new Set([...now].filter((other) => other !== id)));
  }

  const novo = (
    <a className="btn btn-primary btn-small" href="/admin/novo">
      Novo cliente
    </a>
  );
  if (!data.lojas.length) {
    return (
      <>
        <div className="page-head">
          <h1>Nenhum cliente ainda</h1>
          {novo}
        </div>
        <p className="muted">Crie o primeiro para começar a rastrear.</p>
      </>
    );
  }
  return (
    <>
      <div className="page-head">
        <h1>Clientes</h1>
        {novo}
      </div>
      <Flash message={message} />
      <ul className="list">
        {data.lojas.map((l) => (
          <li className="contact-head" key={l.id}>
            <a href={`/admin/c/${l.id}`}>{l.nome}</a>
            {!l.ativa && <span className="badge badge-warn">Desativado</span>}
            <form
              className="inline"
              onSubmit={(e) => {
                e.preventDefault();
                void toggle(l.id, l.ativa);
              }}
            >
              <button className="btn btn-secondary btn-small" type="submit" disabled={busy.has(l.id)}>
                {l.ativa ? 'Desativar' : 'Reativar'}
              </button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
