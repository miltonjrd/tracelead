// @jsxRuntime automatic
import type { ReportDto } from '../../../src/services/adminView.js';

export function ReportView({ data: r }: { data: ReportDto }) {
  return (
    <>
      <div className="page-head">
        <h1>{r.titulo}</h1>
        <div className="week-nav">
          <a className="btn btn-secondary btn-small" href={`?semana=${r.anterior}`}>
            ← Anterior
          </a>
          {r.proxima && (
            <a className="btn btn-secondary btn-small" href={`?semana=${r.proxima}`}>
              Próxima →
            </a>
          )}
        </div>
      </div>
      <p className="muted">{r.gastoSincronizado}</p>

      <div className="tiles">
        {r.blocos.map((b) => (
          <div className="tile" key={b.rotulo}>
            <span className="tile-label">{b.rotulo}</span>
            <span className="tile-value">{b.valor}</span>
          </div>
        ))}
      </div>

      <h2 className="section-title">Por campanha</h2>
      {r.campanhas.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Campanha</th>
                <th className="num">Gasto</th>
                <th className="num">Cliques</th>
                <th className="num">Conversas</th>
                <th className="num">Vendas</th>
                <th className="num">Valor</th>
                <th className="num">Retorno</th>
              </tr>
            </thead>
            <tbody>
              {r.campanhas.map((c) => (
                <tr key={c.chave}>
                  <td>{c.nome}</td>
                  <td className="num">{c.gasto}</td>
                  <td className="num">{c.cliques}</td>
                  <td className="num">{c.conversas}</td>
                  <td className="num">{c.vendas}</td>
                  <td className="num">{c.valor}</td>
                  <td className="num">{c.retorno}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Sem gasto nem conversas de anúncio nesta semana.</p>
      )}
      <p className="muted small">Retorno = valor vendido ÷ gasto. Conversas contam pela data da primeira mensagem; vendas, pela data em que foram marcadas.</p>

      <h2 className="section-title">Por origem</h2>
      {r.origens.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Origem</th>
                <th className="num">Conversas</th>
                <th className="num">Vendas</th>
                <th className="num">Valor</th>
              </tr>
            </thead>
            <tbody>
              {r.origens.map((o) => (
                <tr key={o.origem}>
                  <td>{o.nome}</td>
                  <td className="num">{o.conversas}</td>
                  <td className="num">{o.vendas}</td>
                  <td className="num">{o.valor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Nenhuma conversa nesta semana.</p>
      )}

      <h2 className="section-title">Saúde do rastreio</h2>
      <dl className="facts">
        {r.saude.map((s) => (
          <div key={s.rotulo}>
            <dt>{s.rotulo}</dt>
            <dd>{s.valor}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
