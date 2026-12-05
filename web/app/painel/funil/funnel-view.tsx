// @jsxRuntime automatic
'use client';
import { useState, type FormEvent } from 'react';
import type { StageDto } from '../../../../src/services/funnel.js';
import { useFollow } from '../follow.js';
import { useFunnel } from './use-funnel.js';

interface Props {
  inicial: StageDto[];
  limites: { etapas: number; nome: number };
  modelo: readonly string[];
}

/** The stages and their forms, with the classes and texts of the Fastify screen; nothing reloads. */
export function FunnelView({ inicial, limites, modelo }: Props) {
  const { etapas, aviso, busy, act } = useFunnel(inicial);
  const follow = useFollow();
  const [nova, setNova] = useState('');
  /** Names typed and not saved, by stage id: reading the list again does not erase them. */
  const [typed, setTyped] = useState<Record<number, string>>({});
  const full = etapas.length >= limites.etapas;
  const forget = (id: number) => setTyped(({ [id]: _, ...rest }) => rest);

  async function add(e: FormEvent) {
    e.preventDefault();
    const nome = nova;
    if (await act('', { nome })) setNova((now) => (now === nome ? '' : now));
  }

  async function rename(e: FormEvent, s: StageDto) {
    e.preventDefault();
    // Saved, the field shows the name as the server kept it.
    if (await act(`/${s.id}/renomear`, { nome: typed[s.id] ?? s.nome }, s.id)) forget(s.id);
  }

  async function remove(s: StageDto) {
    const question = s.contatos
      ? `Excluir a etapa “${s.nome}”? Os ${s.contatos} contatos continuam no sistema, só ficam sem etapa.`
      : `Excluir a etapa “${s.nome}”?`;
    if (window.confirm(question) && (await act(`/${s.id}/excluir`, {}, s.id))) forget(s.id);
  }

  return (
    <>
      <div className="page-head">
        <h1>Funil</h1>
      </div>
      <p className="muted">
        Crie as etapas do seu atendimento, na ordem em que o contato avança. Depois, escolha a etapa de cada contato na lista de Contatos. O funil é só para você se organizar e não muda o que é enviado ao Google Ads.
      </p>
      {aviso.ok && (
        <p className="flash flash-ok" role="status">
          {aviso.ok}
        </p>
      )}
      {aviso.erro && aviso.etapa === undefined && (
        <p className="flash flash-erro" role="alert">
          {aviso.erro}
        </p>
      )}
      <form className="stage-add" onSubmit={add}>
        <label htmlFor="nova-etapa">Nova etapa</label>
        <div className="stage-add-row">
          <input
            id="nova-etapa"
            name="nome"
            value={nova}
            onChange={(e) => setNova(e.target.value)}
            maxLength={limites.nome}
            placeholder="Ex.: Visita agendada"
            autoComplete="off"
            required
            disabled={full}
          />
          <button className="btn btn-primary" type="submit" disabled={full || busy}>
            Adicionar
          </button>
        </div>
      </form>
      {etapas.length ? (
        <>
          <h2 className="section-title">
            Etapas <span className="count">{etapas.length}</span>
          </h2>
          <ol className="stage-list">
            {etapas.map((s, i) => (
              <li key={s.id} className="stage-row" id={`etapa-${s.id}`}>
                <form className="stage-name" onSubmit={(e) => rename(e, s)}>
                  <label className="sr-only" htmlFor={`nome-${s.id}`}>{`Nome da etapa ${i + 1}`}</label>
                  <input
                    id={`nome-${s.id}`}
                    name="nome"
                    value={typed[s.id] ?? s.nome}
                    onChange={(e) => setTyped((now) => ({ ...now, [s.id]: e.target.value }))}
                    maxLength={limites.nome}
                    required
                  />
                  <button className="btn btn-secondary" type="submit" disabled={busy}>
                    Salvar
                  </button>
                </form>
                <a className="stage-count muted" href={`/painel?etapa=${s.id}`} onClick={follow}>{`${s.contatos} ${s.contatos === 1 ? 'contato' : 'contatos'}`}</a>
                <div className="stage-actions">
                  <Arrow label={`Mover ${s.nome} para cima`} title="Mover para cima" path="m18 15-6-6-6 6" disabled={busy || i === 0} onClick={() => act(`/${s.id}/subir`, {}, s.id)} />
                  <Arrow label={`Mover ${s.nome} para baixo`} title="Mover para baixo" path="m6 9 6 6 6-6" disabled={busy || i === etapas.length - 1} onClick={() => act(`/${s.id}/descer`, {}, s.id)} />
                  <button className="btn-link" type="button" disabled={busy} onClick={() => remove(s)}>
                    Excluir
                  </button>
                </div>
                {aviso.erro && aviso.etapa === s.id && (
                  <p className="flash flash-erro stage-error" role="alert">
                    {aviso.erro}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <p className="empty">{`Nenhuma etapa ainda. Adicione a primeira acima ou comece com um modelo (${modelo.join(', ')}) e ajuste do seu jeito.`}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act('/modelo');
            }}
          >
            <button className="btn btn-secondary" type="submit" disabled={busy}>
              Usar modelo sugerido
            </button>
          </form>
        </>
      )}
    </>
  );
}

function Arrow({ label, title, path, disabled, onClick }: { label: string; title: string; path: string; disabled: boolean; onClick: () => void }) {
  return (
    <button className="btn btn-secondary btn-icon" type="button" aria-label={label} title={title} disabled={disabled} onClick={onClick}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
}
