// @jsxRuntime automatic

/** Stands where the content of a screen will be, while it is read. */
export function ScreenSkeleton() {
  return (
    <div className="skeleton" role="status">
      <span className="sr-only">Carregando…</span>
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
