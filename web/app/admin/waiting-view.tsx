// @jsxRuntime automatic
'use client';
import { useEffect, useRef } from 'react';
import type { WaitingDto } from '../../../src/services/adminView.js';
import { POLL_MS } from './use-waiting-count.js';

/** Counts and names only, one block per store, with nothing to act on and no sound. */
export function WaitingView({ data, reread }: { data: WaitingDto; reread: () => void }) {
  const again = useRef(reread);
  again.current = reread;
  useEffect(() => {
    const timer = window.setInterval(() => again.current(), POLL_MS);
    // A hidden tab has its timers slowed down: ask again as soon as it is seen.
    const seen = () => void (document.visibilityState === 'visible' && again.current());
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);

  return (
    <>
      <div className="page-head">
        <h1>Sem resposta</h1>
      </div>
      <div id="sem-resposta">
        {!data.lojas.length && <p className="empty">{data.vazio}</p>}
        {data.lojas.map((store) => (
          <section className="card waiting" key={store.id}>
            <h2 className="section-title">
              {store.nome} <span className="count">{store.total}</span>
            </h2>
            {store.aviso && <p className="flash flash-erro">{store.aviso}</p>}
            <ul className="waiting-list">
              {store.leads.map((l) => (
                <li key={l.contactId}>
                  <span>
                    <strong>{l.quem}</strong> <span className="muted">{l.espera}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {data.semAlerta.length > 0 && (
        <>
          <h2 className="section-title">Lojas sem alerta</h2>
          <ul className="list">
            {data.semAlerta.map((s) => (
              <li key={s.id}>
                <a href={`/admin/c/${s.id}/sistema`}>{s.nome}</a> <span className="muted">{s.motivo}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
