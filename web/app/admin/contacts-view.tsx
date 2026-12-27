// @jsxRuntime automatic
'use client';
import { useState } from 'react';
import type { ContactsDto } from '../../../src/services/adminView.js';
import { Flash } from './flash.js';
import { useActions } from './use-actions.js';
import { Select } from '../../lib/select.js';

const IGNORE =
  'Ignorar este contato? Tudo o que foi registrado da conversa (texto, áudios, horários e ficha) é apagado e as próximas mensagens deste número não serão mais registradas. O contato, o funil e as vendas não mudam. Isto não pode ser desfeito.';

export function ContactsView({ data, reread }: { data: ContactsDto; reread: () => void }) {
  /** What was chosen in a select and is not necessarily saved. */
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const { busy, message, run } = useActions();
  const base = `lojas/${data.loja.id}/contatos`;

  async function act(key: string, path: string, body: object) {
    const reply = await run(key, path, body);
    if (reply?.status === 200) reread();
  }

  return (
    <>
      <div className="page-head">
        <h1>Contatos</h1>
        <div className="segmented">
          <a className={data.filtro === 'desconhecida' ? 'active' : ''} href="?filtro=desconhecida">
            Sem origem
          </a>
          <a className={data.filtro === 'todos' ? 'active' : ''} href="?filtro=todos">
            Todos (60 dias)
          </a>
        </div>
      </div>
      <Flash message={message} />
      {data.linhas.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Contato</th>
                <th>Chegou</th>
                <th>Rastreio</th>
                <th>Status</th>
                <th>Origem</th>
              </tr>
            </thead>
            <tbody>
              {data.linhas.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.nome}</strong> <span className="muted nowrap">{c.telefone}</span>
                  </td>
                  <td>{c.chegou}</td>
                  <td>{c.rastreio}</td>
                  <td>{c.status}</td>
                  <td>
                    <form
                      className="inline"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void act(`origem ${c.id}`, `${base}/${c.id}/origem`, { origem: chosen[c.id] ?? c.origem });
                      }}
                    >
                      <Select
                        name="origem"
                        aria-label="Origem"
                        compact
                        value={chosen[c.id] ?? c.origem}
                        onChange={(origem) => setChosen((now) => ({ ...now, [c.id]: origem }))}
                        options={data.origens.map((o) => ({ value: o.valor, label: o.rotulo }))}
                      />
                      <button className="btn btn-secondary btn-small" type="submit" disabled={busy.has(`origem ${c.id}`)}>
                        Salvar
                      </button>
                    </form>
                    <form
                      className="inline"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (window.confirm(IGNORE)) void act(`ignorar ${c.id}`, `${base}/${c.id}/ignorar`, {});
                      }}
                    >
                      <button className="btn btn-danger btn-small" type="submit" disabled={busy.has(`ignorar ${c.id}`)}>
                        Ignorar contato
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">{data.vazio}</p>
      )}
    </>
  );
}
