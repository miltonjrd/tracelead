// @jsxRuntime automatic
'use client';
import type { FormEvent, MouseEvent } from 'react';
import type { Atalho } from '../../../../src/services/results.js';
import type { BreakdownDto, Cartao, ChartDto, ResultsDto } from '../../../../src/services/resultsDto.js';
import { PeriodMemory } from './period-memory.js';
import { useResults } from './use-results.js';

const BASE = '/painel/resultados';

/** A click that asks for another tab or window is the browser's, not the screen's. */
const plain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * Period, cards, chart, breakdowns and attendance, with the classes and texts of the Fastify screen. The
 * shortcuts are links and "Ver" is a GET form, which work without JavaScript; with it nothing reloads.
 */
export function ResultsView({ clientId, inicial, atalhos }: { clientId: number; inicial: ResultsDto; atalhos: readonly { chave: Atalho; rotulo: string }[] }) {
  const { dados, vez, choose } = useResults(inicial);
  const { periodo, grafico, tabela, atendimento } = dados;
  const pick = (chave: Atalho) => (e: MouseEvent) => {
    if (!plain(e)) return;
    e.preventDefault();
    choose(new URLSearchParams({ atalho: chave }));
  };
  const see = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    choose(new URLSearchParams({ de: String(form.get('de')), ate: String(form.get('ate')) }));
  };
  return (
    <>
      <PeriodMemory clientId={clientId} periodo={periodo} />
      <div className="page-head">
        <h1>Resultados</h1>
        <div className="segmented">
          {atalhos.map((s) => (
            <a key={s.chave} className={periodo.atalho === s.chave ? 'active' : ''} href={`${BASE}?atalho=${s.chave}`} onClick={pick(s.chave)}>
              {s.rotulo}
            </a>
          ))}
        </div>
      </div>
      {dados.aviso && (
        <p className="flash flash-erro" role="alert">
          {dados.aviso}
        </p>
      )}
      {/* The key puts the dates of each new reading back in the fields. */}
      <form key={vez} method="get" action={BASE} className="row period-form" onSubmit={see}>
        <label>
          De
          <input type="date" name="de" defaultValue={periodo.de} required />
        </label>
        <label>
          Até
          <input type="date" name="ate" defaultValue={periodo.ate} required />
        </label>
        <button className="btn btn-secondary" type="submit">
          Ver
        </button>
      </form>
      <p className="muted small">{periodo.rotulo}</p>
      <Tiles cartoes={dados.cartoes} />
      {dados.pendentes && <p className="muted small">{dados.pendentes}</p>}
      {dados.vazio ? (
        <p className="empty">Nenhuma conversa nem venda neste período.</p>
      ) : (
        <>
          <h2 className="section-title">{tabela.titulo}</h2>
          <p className="chart-legend small">
            <span>
              <i className="swatch swatch-conversas" aria-hidden="true" />
              Conversas
            </span>
            <span>
              <i className="swatch swatch-vendas" aria-hidden="true" />
              Vendas
            </span>
          </p>
          <Chart grafico={grafico} />
          <details className="small">
            <summary>Ver os números em tabela</summary>
            <Table
              heads={[tabela.coluna, 'Conversas', 'Vendas']}
              rows={tabela.linhas.map((l) => [l.rotulo, l.conversas, l.vendas])}
            />
          </details>
          <h2 className="section-title">Por origem</h2>
          <Breakdown head="Origem" rows={dados.origens} />
          <h2 className="section-title">Por campanha</h2>
          {dados.campanhas.length ? <Breakdown head="Campanha" rows={dados.campanhas} /> : <p className="empty">Nenhum contato de anúncio neste período.</p>}
          {dados.etapas.length > 0 && (
            <>
              <h2 className="section-title">Por etapa do funil</h2>
              <Table heads={['Etapa', 'Contatos']} rows={dados.etapas.map((e) => [e.nome, e.contatos])} />
            </>
          )}
        </>
      )}
      {atendimento && (
        <>
          <h2 className="section-title">Atendimento</h2>
          {atendimento.vazio ? (
            <p className="empty">Nenhuma conversa registrada neste período.</p>
          ) : (
            <>
              <Tiles cartoes={atendimento.cartoes} />
              {atendimento.aguardando && <p className="muted small">{atendimento.aguardando}</p>}
              <h3 className="section-title">Tempo da primeira resposta</h3>
              <Table heads={['Primeira resposta', 'Conversas', '%']} rows={atendimento.faixas.map((f) => [f.rotulo, f.conversas, f.parte])} />
              <p className="muted small">Sem resposta = a loja não mandou nenhuma mensagem até 24 h depois da primeira do cliente.</p>
            </>
          )}
        </>
      )}
    </>
  );
}

function Tiles({ cartoes }: { cartoes: Cartao[] }) {
  return (
    <div className="tiles">
      {cartoes.map((c) => (
        <div key={c.rotulo} className="tile">
          <span className="tile-label">{c.rotulo}</span>
          <span className="tile-value">{c.valor}</span>
        </div>
      ))}
    </div>
  );
}

/** A table whose first column names the row and whose others are numbers. */
function Table({ heads, rows }: { heads: string[]; rows: (string | number)[][] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th key={h} className={i ? 'num' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            // Two campaigns may carry the same name: the position tells them apart.
            <tr key={r}>
              {row.map((cell, i) => (
                <td key={i} className={i ? 'num' : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Breakdown({ head, rows }: { head: string; rows: BreakdownDto[] }) {
  return <Table heads={[head, 'Conversas', 'Vendas', 'Valor']} rows={rows.map((r) => [r.nome, r.conversas, r.vendas, r.valor])} />;
}

/** Drawn as SVG and styled by `.chart*` in public/app.css: the CSP allows no inline style. */
function Chart({ grafico }: { grafico: ChartDto }) {
  return (
    <svg className="chart" viewBox={`0 0 ${grafico.largura} ${grafico.altura}`} role="img" aria-label={grafico.rotulo}>
      {grafico.linhas.map((l) => (
        <g key={l.texto}>
          <line x1={l.x1} x2={l.x2} y1={l.y} y2={l.y} className="chart-grid" />
          <text x={l.textoX} y={l.textoY} textAnchor="end" className="chart-axis">
            {l.texto}
          </text>
        </g>
      ))}
      {grafico.barras.map((b) => (
        <g key={`${b.tipo} ${b.x}`} className={`bar bar-${b.tipo}`}>
          <title>{b.texto}</title>
          <rect x={b.x} y={b.y} width={b.largura} height={b.altura} fill="transparent" />
          <path d={b.d} />
        </g>
      ))}
      {grafico.eixo.map((e) => (
        <text key={e.x} x={e.x} y={e.y} textAnchor="middle" className="chart-axis">
          {e.texto}
        </text>
      ))}
    </svg>
  );
}
