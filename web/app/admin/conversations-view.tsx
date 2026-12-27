// @jsxRuntime automatic
"use client";
import type { FormEvent } from "react";
import type { ConversationsDto } from "../../../src/services/conversationScreens.js";
import { TableSkeleton } from "./skeleton.js";
import { Select } from "../../lib/select.js";

const FILTERS = [
  "q",
  "de",
  "ate",
  "origem",
  "resultado",
  "situacao",
  "ficha",
] as const;

// The dates start from the newest; the others from A to Z.
const COLUMNS = [
  ["contato", "Contato", "asc"],
  ["origem", "Origem", "asc"],
  ["resultado", "Resultado", "asc"],
  ["ficha", "Ficha", "asc"],
  ["primeiro", "Primeiro contato", "desc"],
  ["ultima", "Última mensagem", "desc"],
  ["falou", "Falou por último", "asc"],
] as const;

interface Props {
  data: ConversationsDto;
  /** What an action on another screen left to be said here. */
  aviso?: string;
  /** Another filter or page is being read: the form stays and the results wait. */
  loading?: boolean;
  /** Changes the address without loading a page. */
  go: (href: string) => void;
}

export function ConversationsView({ data, aviso, loading, go }: Props) {
  const base = `/admin/c/${data.loja.id}/conversas`;
  const { form, opcoes } = data;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const draw =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "sortear";
    const typed = new FormData(e.currentTarget);
    const query = new URLSearchParams(
      [...FILTERS, "n"].flatMap((k) =>
        typed.get(k) ? [[k, String(typed.get(k))]] : [],
      ),
    );
    if (draw) query.set("acao", "sortear");
    if (data.ordem) {
      query.set("ordem", data.ordem.key);
      query.set("dir", data.ordem.dir);
    }
    go(`${base}?${query}`);
  }

  const pageHref = (page: number) => {
    const query = new URLSearchParams(
      FILTERS.flatMap((k) => (form[k] ? [[k, form[k]]] : [])),
    );
    query.set("pagina", String(page));
    if (data.ordem) {
      query.set("ordem", data.ordem.key);
      query.set("dir", data.ordem.dir);
    }
    return `${base}?${query}`;
  };

  // Ordering goes back to the first page; a drawn sample stays the same one.
  const sortHref = (key: string, first: "asc" | "desc") => {
    const query = new URLSearchParams(
      FILTERS.flatMap((k) => (form[k] ? [[k, form[k]]] : [])),
    );
    if (data.amostra !== null) query.set("amostra", data.amostra);
    query.set("ordem", key);
    query.set(
      "dir",
      data.ordem?.key !== key
        ? first
        : data.ordem.dir === "asc"
          ? "desc"
          : "asc",
    );
    return `${base}?${query}`;
  };

  const select = (name: keyof ConversationsDto["opcoes"], label: string) => (
    <label>
      {label}
      <Select
        name={name}
        aria-label={label}
        className="w-full"
        defaultValue={form[name]}
        options={[{ value: "", label: "Todos" }, ...opcoes[name].map((o) => ({ value: o.valor, label: o.rotulo }))]}
      />
    </label>
  );

  return (
    <>
      <div className="page-head">
        <h1>Conversas</h1>
        <a
          className="btn btn-secondary btn-small"
          href={`/admin/c/${data.loja.id}/leituras/opcoes`}
        >
          Opções da ficha
        </a>
      </div>
      {aviso && (
        <p className="flash flash-ok" role="status">
          {aviso}
        </p>
      )}
      {!data.conteudo && (
        <p className="flash flash-erro" role="status">
          Esta loja não está em “Conteúdo”: as conversas mostram só horários e
          remetentes. Para ler o texto e ouvir os áudios, ligue “Conteúdo” em{" "}
          <a href={`/admin/c/${data.loja.id}/sistema`}>Sistema</a>.
        </p>
      )}
      <form className="card stack" onSubmit={submit} key={JSON.stringify(form)}>
        <div className="grid-form grid-form-fit">
          <label>
            Buscar telefone ou nome
            <input name="q" defaultValue={form.q} autoComplete="off" />
          </label>
          <label>
            Última mensagem de
            <input type="date" name="de" defaultValue={form.de} />
          </label>
          <label>
            até
            <input type="date" name="ate" defaultValue={form.ate} />
          </label>
          {select("origem", "Origem")}
          {select("resultado", "Resultado")}
          {select("situacao", "Situação")}
          {select("ficha", "Ficha")}
        </div>
        <div className="row">
          <button className="btn btn-primary" type="submit">
            Filtrar
          </button>
          <a className="btn btn-secondary" href={base}>
            Limpar filtros
          </a>
          <label className="inline-field">
            Sortear{" "}
            <input
              type="number"
              name="n"
              min={1}
              max={50}
              defaultValue={form.n}
              aria-label="Quantas conversas sortear"
            />{" "}
            conversas sem ficha
          </label>
          <button
            className="btn btn-secondary"
            type="submit"
            name="acao"
            value="sortear"
          >
            Sortear conversas
          </button>
        </div>
      </form>

      {loading ? (
        <TableSkeleton columns={7} label="Carregando conversas…" />
      ) : (
        <>
          {data.amostra === null ? (
            <p className="muted small">{data.titulo}</p>
          ) : (
            <h2 className="section-title">{data.titulo}</h2>
          )}
          {data.linhas.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {COLUMNS.map(([key, label, first]) => {
                      const dir =
                        data.ordem?.key === key ? data.ordem.dir : null;
                      return (
                        <th
                          key={key}
                          aria-sort={
                            dir
                              ? dir === "asc"
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                        >
                          <a href={sortHref(key, first)}>{label}</a>
                          {dir && (
                            <span aria-hidden="true">
                              {dir === "asc" ? " ↑" : " ↓"}
                            </span>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {data.linhas.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <a href={`${base}/${r.id}`}>{r.contato}</a>
                        {r.telefone && (
                          <>
                            <br />
                            <span className="small muted">{r.telefone}</span>
                          </>
                        )}
                      </td>
                      <td>
                        {r.origem ?? <span className="muted">sem contato</span>}
                        {r.campanha && (
                          <>
                            <br />
                            <span className="small muted">{r.campanha}</span>
                          </>
                        )}
                      </td>
                      <td>{r.resultado}</td>
                      <td>
                        {r.ficha ? (
                          <>
                            {r.ficha.titulo}
                            {r.ficha.nota && (
                              <>
                                <br />
                                <span className="small muted">
                                  {r.ficha.nota}
                                </span>
                              </>
                            )}
                          </>
                        ) : (
                          <span className="muted">sem ficha</span>
                        )}
                      </td>
                      <td>{r.primeiro}</td>
                      <td>{r.ultima}</td>
                      <td>{r.falouPorUltimo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">{data.vazio}</p>
          )}
          {data.amostra === null && data.paginas > 1 && (
            <div className="week-nav">
              {data.pagina > 1 && (
                <a
                  className="btn btn-secondary btn-small"
                  href={pageHref(data.pagina - 1)}
                >
                  ← Anterior
                </a>
              )}
              <span className="muted small">
                Página {data.pagina} de {data.paginas}
              </span>
              {data.pagina < data.paginas && (
                <a
                  className="btn btn-secondary btn-small"
                  href={pageHref(data.pagina + 1)}
                >
                  Próxima →
                </a>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
