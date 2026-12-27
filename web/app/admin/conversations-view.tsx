// @jsxRuntime automatic
"use client";
import { ChevronDownIcon, ChevronUpIcon, GearIcon } from "@radix-ui/react-icons";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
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

const FORM = "filtro-conversas";
/** The choice of period that opens the two dates. */
const CUSTOM = "personalizado";

/** On a phone the titles of the table are gone, and two dates side by side need their names. */
const onPhone = (label: string) => <span className="min-[641px]:hidden">{label}: </span>;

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

  const formRef = useRef<HTMLFormElement>(null);
  // The period asked for, ahead of `form` while the list is still being read.
  const [period, setPeriod] = useState({ de: form.de, ate: form.ate });
  const [seen, setSeen] = useState(period);
  const [picked, setPicked] = useState(false);
  if (seen.de !== form.de || seen.ate !== form.ate) {
    setSeen({ de: form.de, ate: form.ate });
    setPeriod({ de: form.de, ate: form.ate });
  }
  const shortcut = data.atalhos.find((a) => a.de === period.de && a.ate === period.ate);
  const choice = picked ? CUSTOM : (shortcut?.label ?? (period.de || period.ate ? CUSTOM : ""));
  // The fields follow the address, as after "Limpar filtros" or "back". The form is not remounted, so
  // that applying a filter keeps the focus, and what is being typed is not written over.
  useLayoutEffect(() => {
    for (const name of ["q", "n"] as const) {
      const field = formRef.current!.elements.namedItem(name) as HTMLInputElement;
      if (field !== document.activeElement) field.value = String(form[name]);
    }
  }, [form.q, form.n]);

  /** Reads the list by what the form has now, or draws from it. */
  function apply(fields: HTMLFormElement, draw = false, dates = period) {
    const typed = new FormData(fields);
    typed.set("de", dates.de);
    typed.set("ate", dates.ate);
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

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    apply(
      e.currentTarget,
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "sortear",
    );
  }

  function choosePeriod(value: string) {
    setPicked(value === CUSTOM);
    if (value === CUSTOM) return;
    const found = data.atalhos.find((a) => a.label === value);
    const dates = { de: found?.de ?? "", ate: found?.ate ?? "" };
    setPeriod(dates);
    apply(formRef.current!, false, dates);
  }

  // A year still being typed comes as 0002, 0020, 0202: it waits for the whole one.
  function typeDate(name: "de" | "ate", value: string) {
    const dates = { ...period, [name]: value };
    setPeriod(dates);
    if (!value || value >= "1000") apply(formRef.current!, false, dates);
  }

  const dateField = (name: "de" | "ate", label: string) => (
    <label className="m-0 flex items-center gap-2">
      {label}
      <input
        form={FORM}
        type="date"
        name={name}
        className="min-h-11! w-auto!"
        value={period[name]}
        onChange={(e) => typeDate(name, e.currentTarget.value)}
      />
    </label>
  );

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
        onChange={(_, field) => apply(field.form!)}
        options={[{ value: "", label: "Todos" }, ...opcoes[name].map((o) => ({ value: o.valor, label: o.rotulo }))]}
      />
    </label>
  );

  return (
    <>
      <div className="page-head">
        <h1>Conversas</h1>
        <div className="flex flex-wrap items-center gap-2">
          {choice === CUSTOM && (
            <>
              {dateField("de", "De")}
              {dateField("ate", "até")}
            </>
          )}
          <Select
            name="periodo"
            aria-label="Período da última mensagem"
            value={choice}
            onChange={choosePeriod}
            options={[
              { value: "", label: "Todo o período" },
              ...data.atalhos.map((a) => ({ value: a.label, label: a.label })),
              { value: CUSTOM, label: "Personalizado" },
            ]}
          />
          <a
            className="btn btn-secondary btn-icon min-h-11! w-11!"
            href={`/admin/c/${data.loja.id}/leituras/opcoes`}
            aria-label="Opções da ficha"
            title="Opções da ficha"
          >
            <GearIcon width={20} height={20} aria-hidden />
          </a>
        </div>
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
      <form id={FORM} ref={formRef} onSubmit={submit}>
        {/* The search has its own line, apart from the filters; it is the same form. */}
        <div className="search" role="search">
          <label className="sr-only" htmlFor="busca">
            Buscar telefone ou nome
          </label>
          <input
            id="busca"
            className="min-h-10!"
            type="search"
            name="q"
            defaultValue={form.q}
            placeholder="Buscar telefone ou nome"
            autoComplete="off"
          />
          <button
            className="btn btn-secondary btn-icon min-h-10! w-10!"
            type="submit"
            aria-label="Pesquisar"
            title="Pesquisar"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </button>
        </div>
        <div className="card stack">
          <div className="grid-form grid-form-fit">
            {select("origem", "Origem")}
            {select("resultado", "Resultado")}
            {select("situacao", "Situação")}
            {select("ficha", "Ficha")}
            <a className="btn btn-secondary self-end" href={base} onClick={() => setPicked(false)}>
              Limpar filtros
            </a>
          </div>
          <div className="row">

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
            // The list of the panel's contacts; with more columns, it scrolls where they do not fit.
            <div className="overflow-x-auto">
              <table className="contacts min-[641px]:[&_:is(th,td)]:px-2.5!">
                <thead>
                  <tr>
                    {COLUMNS.map(([key, label, first]) => {
                      const dir =
                        data.ordem?.key === key ? data.ordem.dir : null;
                      const Icon = dir === "asc" ? ChevronUpIcon : ChevronDownIcon;
                      return (
                        <th
                          key={key}
                          scope="col"
                          aria-sort={
                            dir
                              ? dir === "asc"
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                        >
                          <a
                            className="inline-flex items-center gap-1 whitespace-nowrap no-underline text-inherit!"
                            href={sortHref(key, first)}
                          >
                            {label}
                            <Icon className={dir ? "text-(--text)" : "opacity-35"} aria-hidden />
                          </a>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {data.linhas.map((r) => (
                    <tr key={r.id}>
                      <td data-label="Contato">
                        <strong>
                          <a href={`${base}/${r.id}`}>{r.contato}</a>
                        </strong>
                        {r.telefone && (
                          <span className="muted phone text-xs! whitespace-nowrap">
                            {r.telefone}
                          </span>
                        )}
                      </td>
                      <td data-label="Origem">
                        {r.origem ? (
                          <span className={`badge badge-${opcoes.origem.find((o) => o.rotulo === r.origem)?.valor}`}>
                            {r.origem}
                          </span>
                        ) : (
                          <span className="muted">sem contato</span>
                        )}
                        {r.campanha && (
                          <span className="small muted block">{r.campanha}</span>
                        )}
                      </td>
                      <td data-label="Resultado">{r.resultado}</td>
                      <td data-label="Ficha">
                        {r.ficha ? (
                          <>
                            {r.ficha.titulo}
                            {r.ficha.nota && (
                              <span className="small muted block">{r.ficha.nota}</span>
                            )}
                          </>
                        ) : (
                          <span className="muted">sem ficha</span>
                        )}
                      </td>
                      <td data-label="Primeiro contato" className="meta">
                        {onPhone("Primeiro contato")}
                        {r.primeiro}
                      </td>
                      <td data-label="Última mensagem" className="meta">
                        {onPhone("Última mensagem")}
                        {r.ultima}
                      </td>
                      <td data-label="Falou por último">
                        {onPhone("Falou por último")}
                        {r.falouPorUltimo}
                      </td>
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
