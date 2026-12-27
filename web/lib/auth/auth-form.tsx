// @jsxRuntime automatic
'use client';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

const TOO_MANY = 'Muitas tentativas. Aguarde um minuto e tente de novo.';
const NOT_SENT = 'Não deu para enviar. Confira a conexão e tente de novo.';

/**
 * A form posted to Fastify without leaving the screen, so what was typed stays after a refusal. The
 * button works only once the page is alive: before that the browser would post on its own.
 */
export function AuthForm({ action, title, intro, button, children, after }: { action: string; title: string; intro?: ReactNode; button: string; children: ReactNode; after?: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    setReady(true);
    navigator.serviceWorker?.register('/sw.js').catch(() => {});
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    let failure = NOT_SENT;
    try {
      const body = new URLSearchParams(new FormData(event.currentTarget) as unknown as Record<string, string>);
      const res = await fetch(action, { method: 'POST', headers: { accept: 'application/json' }, body });
      if (res.status === 429) failure = TOO_MANY;
      else {
        const reply = (await res.json()) as { destino?: string; erro?: string };
        // Still busy: the next screen is on its way.
        if (reply.destino) return window.location.assign(reply.destino);
        if (reply.erro) failure = reply.erro;
      }
    } catch {
      // No answer, or one that is not JSON: the message for a send that failed.
    }
    busy.current = false;
    setPending(false);
    setError(failure);
    form.current?.querySelector('input')?.focus();
  }

  return (
    <form ref={form} method="post" action={action} className="card auth" onSubmit={submit}>
      <h1>{title}</h1>
      {intro}
      {error && (
        <p className="flash flash-erro" role="alert">
          {error}
        </p>
      )}
      {children}
      <button className="btn btn-primary" type="submit" disabled={!ready || pending}>
        {button}
      </button>
      {after}
    </form>
  );
}
