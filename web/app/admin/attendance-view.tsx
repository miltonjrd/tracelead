// @jsxRuntime automatic
import type { AttendanceDto, BandRow, CrossRow } from '../../../src/services/analysisView.js';
import { PeriodHead } from './period-head.js';

function Bands({ rows }: { rows: BandRow[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Primeira resposta</th>
            <th className="num">Conversas</th>
            <th className="num">%</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.rotulo}>
              <td>{r.rotulo}</td>
              <td className="num">{r.conversas}</td>
              <td className="num">{r.parte}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cross({ title, first, columns, rows }: { title: string; first: string; columns: string[]; rows: CrossRow[] }) {
  if (!rows.length) return null;
  return (
    <>
      <h3 className="section-title">{title}</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{first}</th>
              {columns.map((c) => (
                <th className="num" key={c}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.nome}>
                <td>{r.nome}</td>
                {r.contagens.map((n, i) => (
                  <td className="num" key={i}>
                    {n}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function AttendanceView({ data, go }: { data: AttendanceDto; go: (href: string) => void }) {
  const store = `/admin/c/${data.loja.id}`;
  const d = data.dados;
  const head = <PeriodHead title="Atendimento" base={`${store}/atendimento`} period={data.periodo} error={data.erro} go={go} />;

  if (data.estado === 'desligado') {
    return (
      <>
        {head}
        <p className="empty">
          O registro de conversas está desligado para esta loja. Para ver o atendimento, ligue “Só horários” em <a href={`${store}/sistema`}>Sistema</a>. Só vale para as mensagens a partir daí.
        </p>
      </>
    );
  }
  const since = <p className="muted small">{data.desde}</p>;
  if (!d) {
    return (
      <>
        {head}
        <p className="empty">Nenhuma conversa com mensagem do cliente neste período.</p>
        {since}
      </>
    );
  }

  return (
    <>
      {head}
      {since}
      <div className="tiles">
        {d.blocos.map((b) => (
          <div className="tile" key={b.rotulo}>
            <span className="tile-label">{b.rotulo}</span>
            <span className="tile-value">{b.valor}</span>
          </div>
        ))}
      </div>
      {d.aguardando && <p className="muted small">{d.aguardando}</p>}

      <h2 className="section-title">Tempo da primeira resposta</h2>
      <Bands rows={d.faixas} />
      <p className="muted small">Sem resposta = a loja não mandou nenhuma mensagem até 24 h depois da primeira do cliente.</p>

      <div className="two-col">
        {[d.noHorario, d.foraDoHorario].map((half) => (
          <div key={half.titulo}>
            <h3 className="section-title">{half.titulo}</h3>
            <Bands rows={half.faixas} />
          </div>
        ))}
      </div>
      <p className="muted small">
        O horário comercial é o configurado em <a href={`${store}/sistema`}>Sistema</a>.
      </p>

      <h2 className="section-title">Paradas e follow-up</h2>
      <dl className="facts">
        {d.paradas.map((p) => (
          <div key={p.rotulo}>
            <dt>{p.rotulo}</dt>
            <dd>{p.valor}</dd>
          </div>
        ))}
      </dl>

      <h2 className="section-title">Resposta e resultado</h2>
      {d.resultado ? (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Primeira resposta</th>
                  <th className="num">Vendeu</th>
                  <th className="num">Não comprou</th>
                  <th className="num">Aberto</th>
                </tr>
              </thead>
              <tbody>
                {d.resultado.map((r) => (
                  <tr key={r.rotulo}>
                    <td>{r.rotulo}</td>
                    <td className="num">{r.vendeu}</td>
                    <td className="num">{r.naoComprou}</td>
                    <td className="num">{r.aberto}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Cross title="Por origem" first="Origem" columns={d.colunasFaixas} rows={d.porOrigem} />
          <Cross title="Por campanha" first="Campanha" columns={d.colunasFaixas} rows={d.porCampanha} />
        </>
      ) : (
        <p className="empty">Nenhuma conversa deste período está ligada a um contato.</p>
      )}
      {d.semContato && <p className="muted small">{d.semContato}</p>}
    </>
  );
}
