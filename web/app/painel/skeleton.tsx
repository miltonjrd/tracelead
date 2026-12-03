// @jsxRuntime automatic

/** Stands where the lists, their counts and the pager will be. */
export function ListSkeleton() {
  return (
    <div className="skeleton" role="status">
      <span className="sr-only">Carregando contatos…</span>
      {[1, 2, 3, 4, 5].map((n) => (
        <div className="skeleton-row" key={n} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
