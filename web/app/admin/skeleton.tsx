// @jsxRuntime automatic
import type { Route } from "./routes.js";

type Shape = "list" | "report" | "table" | "cards" | "form" | "conversation";

/** Each screen waits with the shape of what it will show. */
const SHAPES: Record<Route["tela"], Shape> = {
  novo: "form",
  relatorio: "report",
  atendimento: "report",
  leituras: "report",
  contatos: "table",
  conversas: "table",
  espera: "table",
  exportacoes: "table",
  vendas: "cards",
  sistema: "form",
  opcoes: "form",
  conversa: "conversation",
};

const N = (count: number) => Array.from({ length: count }, (_, i) => i);
const Bar = ({ w }: { w?: string }) => (
  <span className="sk-bar" style={w ? { width: w } : undefined} />
);

/** A table that is still being read: its header and rows, without a word of them. */
export function TableSkeleton({
  columns = 4,
  rows = 6,
  label = "Carregando…",
}: {
  columns?: number;
  rows?: number;
  label?: string;
}) {
  const grid = { gridTemplateColumns: `2fr ${"1fr ".repeat(columns - 1)}` };
  return (
    <div className="skeleton sk-table" role="status">
      <span className="sr-only">{label}</span>
      <div className="sk-table-head" style={grid} aria-hidden="true">
        {N(columns).map((n) => (
          <Bar key={n} w="50%" />
        ))}
      </div>
      {N(rows).map((n) => (
        <div className="sk-table-row" style={grid} key={n} aria-hidden="true">
          {N(columns).map((c) => (
            <Bar key={c} w={c === 0 ? "70%" : undefined} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** The messages of a conversation, as bubbles from both sides. */
export function ThreadSkeleton() {
  return (
    <div className="skeleton sk-thread" role="status">
      <span className="sr-only">Carregando mensagens…</span>
      {[false, true, false, false, true].map((mine, n) => (
        <div
          className={`sk-bubble${mine ? " sk-bubble-mine" : ""}`}
          key={n}
          aria-hidden="true"
        >
          <Bar w="35%" />
          <Bar />
          {n % 2 === 0 && <Bar w="60%" />}
        </div>
      ))}
    </div>
  );
}

const Card = ({ lines }: { lines: number }) => (
  <div className="sk-card" aria-hidden="true">
    <Bar w="30%" />
    {N(lines).map((n) => (
      <Bar key={n} w={n % 2 ? "80%" : undefined} />
    ))}
  </div>
);

/** Stands where the content of a screen will be, while it is read. `title` is known from the address. */
export function ScreenSkeleton({
  tela,
  title,
}: {
  tela: Route["tela"];
  title: string;
}) {
  const shape = SHAPES[tela];
  const head = (
    <div className="page-head">
      <h1>{title}</h1>
    </div>
  );
  if (shape === "conversation") {
    return (
      <>
        {head}
        <div className="conv-layout">
          <section>
            <ThreadSkeleton />
          </section>
          <aside className="stack">
            <div className="sk-stack" aria-hidden="true">
              <Card lines={3} />
              <Card lines={4} />
            </div>
          </aside>
        </div>
      </>
    );
  }
  if (shape === "table") {
    return (
      <>
        {head}
        {tela === "conversas" && (
          <>
            <div className="search" aria-hidden="true">
              <Bar />
            </div>
            <div className="sk-card sk-filters" aria-hidden="true">
              {N(4).map((n) => (
                <Bar key={n} />
              ))}
            </div>
          </>
        )}
        <TableSkeleton columns={tela === "conversas" ? 7 : 4} />
      </>
    );
  }
  if (shape === "report") {
    return (
      <>
        {head}
        <div className="skeleton sk-stack" role="status">
          <span className="sr-only">Carregando…</span>
          <div className="sk-tiles" aria-hidden="true">
            {N(4).map((n) => (
              <div className="sk-card" key={n}>
                <Bar w="50%" />
                <Bar w="70%" />
              </div>
            ))}
          </div>
          <Card lines={5} />
        </div>
      </>
    );
  }
  const cards = shape === "list" ? 4 : shape === "cards" ? 3 : 2;
  return (
    <>
      {head}
      <div className="skeleton sk-stack" role="status">
        <span className="sr-only">Carregando…</span>
        {N(cards).map((n) => (
          <Card key={n} lines={shape === "list" ? 1 : 3} />
        ))}
      </div>
    </>
  );
}
