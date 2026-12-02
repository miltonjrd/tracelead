// @jsxRuntime automatic
'use client';
import type { StageDto } from '../../../../src/services/funnel.js';

interface Props {
  inicial: StageDto[];
  limites: { etapas: number; nome: number };
  modelo: readonly string[];
}

/** The stages and their forms, with the classes and texts of the Fastify screen. */
export function FunnelView({ inicial: etapas, limites, modelo }: Props) {
  const full = etapas.length >= limites.etapas;
  return (
    <>
      <div className="page-head">
        <h1>Funil</h1>
      </div>
      <p className="muted">
        Crie as etapas do seu atendimento, na ordem em que o contato avança. Depois, escolha a etapa de cada contato na lista de Contatos. O funil é só para você se organizar e não muda o que é enviado ao Google Ads.
      </p>
      <form className="stage-add">
        <label htmlFor="nova-etapa">Nova etapa</label>
        <div className="stage-add-row">
          <input id="nova-etapa" name="nome" maxLength={limites.nome} placeholder="Ex.: Visita agendada" autoComplete="off" required disabled={full} />
          <button className="btn btn-primary" type="submit" disabled={full}>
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
              <StageRow key={s.id} stage={s} index={i} total={etapas.length} maxName={limites.nome} />
            ))}
          </ol>
        </>
      ) : (
        <>
          <p className="empty">{`Nenhuma etapa ainda. Adicione a primeira acima ou comece com um modelo (${modelo.join(', ')}) e ajuste do seu jeito.`}</p>
          <form>
            <button className="btn btn-secondary" type="submit">
              Usar modelo sugerido
            </button>
          </form>
        </>
      )}
    </>
  );
}

function StageRow({ stage: s, index, total, maxName }: { stage: StageDto; index: number; total: number; maxName: number }) {
  return (
    <li className="stage-row" id={`etapa-${s.id}`}>
      <form className="stage-name">
        <label className="sr-only" htmlFor={`nome-${s.id}`}>{`Nome da etapa ${index + 1}`}</label>
        <input id={`nome-${s.id}`} name="nome" defaultValue={s.nome} maxLength={maxName} required />
        <button className="btn btn-secondary" type="submit">
          Salvar
        </button>
      </form>
      <a className="stage-count muted" href={`/painel?etapa=${s.id}`}>{`${s.contatos} ${s.contatos === 1 ? 'contato' : 'contatos'}`}</a>
      <div className="stage-actions">
        <Arrow label={`Mover ${s.nome} para cima`} title="Mover para cima" path="m18 15-6-6-6 6" disabled={index === 0} />
        <Arrow label={`Mover ${s.nome} para baixo`} title="Mover para baixo" path="m6 9 6 6 6-6" disabled={index === total - 1} />
        <button className="btn-link" type="button">
          Excluir
        </button>
      </div>
      {null}
    </li>
  );
}

function Arrow({ label, title, path, disabled }: { label: string; title: string; path: string; disabled: boolean }) {
  return (
    <button className="btn btn-secondary btn-icon" type="button" aria-label={label} title={title} disabled={disabled}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
}
