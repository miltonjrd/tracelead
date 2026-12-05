// @jsxRuntime automatic
import type { ReadingsDto } from '../../../src/services/analysisView.js';
import { PeriodHead } from './period-head.js';

function Counts({ title, column, rows, empty }: { title: string; column: string; rows: { nome: string; fichas: number }[]; empty: string }) {
  return (
    <>
      <h3 className="section-title">{title}</h3>
      {rows.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{column}</th>
                <th className="num">Fichas</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.nome}>
                  <td>{r.nome}</td>
                  <td className="num">{r.fichas}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">{empty}</p>
      )}
    </>
  );
}

export function ReadingsView({ data, go }: { data: ReadingsDto; go: (href: string) => void }) {
  const store = `/admin/c/${data.loja.id}`;
  const d = data.dados;
  const head = <PeriodHead title="Leituras" base={`${store}/leituras`} period={data.periodo} error={data.erro} go={go} />;
  const options = <a href={`${store}/leituras/opcoes`}>Opções da ficha</a>;

  if (!d) {
    return (
      <>
        {head}
        <p className="empty">
          Nenhuma ficha salva neste período. Leia uma conversa em <a href={`${store}/conversas`}>Conversas</a> e salve a ficha.
        </p>
        <p className="muted small">Edite os motivos, as objeções e os critérios em {options}.</p>
      </>
    );
  }

  return (
    <>
      {head}
      {d.poucas && (
        <p className="flash flash-erro" role="status">
          {d.poucas}
        </p>
      )}
      <div className="tiles">
        {d.blocos.map((b) => (
          <div className="tile" key={b.rotulo}>
            <span className="tile-label">{b.rotulo}</span>
            <span className="tile-value">{b.valor}</span>
          </div>
        ))}
      </div>
      <p className="muted small">
        Contam as fichas salvas no período. A nota é a parcela dos pontos possíveis (Fez 2, Parcial 1, Não fez 0; “Não se aplica” fica fora). Edite as listas em {options}.
      </p>

      <Counts title="Motivos de perda" column="Motivo" rows={d.motivos} empty="Nenhum motivo de perda marcado." />
      <Counts title="Objeções" column="Objeção" rows={d.objecoes} empty="Nenhuma objeção marcada." />

      <h3 className="section-title">Critérios de atendimento</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Critério</th>
              <th className="num">Fez</th>
              <th className="num">Parcial</th>
              <th className="num">Não fez</th>
              <th className="num">Avaliadas</th>
            </tr>
          </thead>
          <tbody>
            {d.criterios.map((c) => (
              <tr key={c.id} className={c.pior ? 'highlight' : undefined}>
                <td>
                  {c.nome}
                  {c.pior && (
                    <>
                      {' '}
                      <span className="badge badge-warn">mais “não fez”</span>
                    </>
                  )}
                </td>
                <td className="num">{c.fez}</td>
                <td className="num">{c.parcial}</td>
                <td className="num">{c.naoFez}</td>
                <td className="num">{c.avaliadas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d.pior ? (
        <p className="muted small">
          O critério com mais “não fez” é <strong>{d.pior.nome}</strong>: {d.pior.naoFez} de {d.pior.avaliadas} fichas.
        </p>
      ) : (
        <p className="muted small">Nenhum critério foi marcado como “não fez”.</p>
      )}

      <h3 className="section-title">Qualidade do lead e resultado</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Qualidade</th>
              <th className="num">Vendeu</th>
              <th className="num">Não comprou</th>
              <th className="num">Aberto</th>
            </tr>
          </thead>
          <tbody>
            {d.qualidade.map((q) => (
              <tr key={q.rotulo}>
                <td>{q.rotulo}</td>
                <td className="num">{q.vendeu}</td>
                <td className="num">{q.naoComprou}</td>
                <td className="num">{q.aberto}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d.semContato && <p className="muted small">{d.semContato}</p>}

      <h3 className="section-title">Nota média por tempo da primeira resposta</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Primeira resposta</th>
              <th className="num">Fichas</th>
              <th className="num">Nota média</th>
            </tr>
          </thead>
          <tbody>
            {d.porTempo.map((t) => (
              <tr key={t.rotulo}>
                <td>{t.rotulo}</td>
                <td className="num">{t.fichas}</td>
                <td className="num">{t.nota}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
