// @jsxRuntime automatic
'use client';
import type { ExportsDto } from '../../../src/services/adminSystemView.js';
import { Flash } from './flash.js';
import { useActions } from './use-actions.js';

export function ExportsView({ data, update, reread }: { data: ExportsDto; update: (next: ExportsDto) => void; reread: () => void }) {
  const { busy, message, run } = useActions(reread);

  async function act(key: string, path: string, body: object = {}) {
    const reply = await run(key, `lojas/${data.loja.id}/exportacoes${path}`, body);
    if (reply?.status === 200) update(reply.body);
  }

  return (
    <>
      <div className="page-head">
        <h1>Exportações para o Google Ads</h1>
      </div>
      <Flash message={message} />
      <div className="two-col">
        {data.caixas.map((c) => (
          <div className="card" key={c.tipo}>
            <h3>{c.titulo}</h3>
            <p className="tile-value">{c.prontos}</p>
            <p className="muted small">{c.texto}</p>
            <button className="btn btn-primary" type="button" disabled={!c.prontos || busy.has(c.tipo)} onClick={() => void act(c.tipo, '', { tipo: c.tipo })}>
              Gerar arquivo
            </button>
          </div>
        ))}
      </div>
      {data.semIdentificador && <p className="muted small">{data.semIdentificador}</p>}
      {data.semPreco && <p className="muted small">{data.semPreco}</p>}
      <p className="muted small">Gere o arquivo, baixe e importe na Central de dados do Google Ads (Data Manager). Depois marque como importado.</p>
      <p className="muted small">Conversões com gbraid ou wbraid exigem que a ação de conversão no Google Ads esteja com a contagem em “Todas”.</p>

      <h2 className="section-title">Arquivos gerados</h2>
      {data.arquivos.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Arquivo</th>
                <th>Tipo</th>
                <th className="num">Linhas</th>
                <th className="num">Valor</th>
                <th>Gerado</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.arquivos.map((f) => (
                <tr key={f.arquivo}>
                  <td>
                    <a href={f.href}>{f.arquivo}</a>
                  </td>
                  <td>{f.tipo}</td>
                  <td className="num">{f.linhas}</td>
                  <td className="num">{f.valor}</td>
                  <td>{f.gerado}</td>
                  <td>{f.status}</td>
                  <td>
                    {!f.importado && (
                      <button
                        className="btn btn-secondary btn-small"
                        type="button"
                        disabled={busy.has(f.arquivo)}
                        onClick={() => void act(f.arquivo, `/${encodeURIComponent(f.arquivo)}/importado`)}
                      >
                        Marcar importado
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Nenhum arquivo gerado ainda.</p>
      )}
    </>
  );
}
