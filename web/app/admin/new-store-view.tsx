// @jsxRuntime automatic
'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { NETWORK_ERROR } from '../painel/use-contacts.js';
import { Flash, type Message } from './flash.js';
import { send } from './send.js';
import { Select } from '../../lib/select.js';

/** What "Criar cliente" answers. The password exists only here, in the memory of this visit. */
export interface CreatedStore {
  loja: { id: number; nome: string };
  snippet: string;
  login: { username: string; password: string } | null;
}

const EMPTY = { name: '', timezone: 'America/Sao_Paulo', adsCustomerId: '', whatsappMode: 'baileys', username: '' };

export function NewStoreView({ data, update }: { data: CreatedStore | null; update: (next: CreatedStore | null) => void }) {
  const [values, setValues] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  // A browser that keeps the page for "back" must not keep the password with it.
  useEffect(() => {
    const forget = () => update(null);
    window.addEventListener('pagehide', forget);
    return () => window.removeEventListener('pagehide', forget);
  }, [update]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const reply = await send('lojas', values);
    if (!reply) return;
    setBusy(false);
    if (reply.status === 200) {
      window.scrollTo(0, 0);
      return update(reply.body as CreatedStore);
    }
    setMessage({ kind: 'erro', text: reply.status === 422 ? reply.body.erro : NETWORK_ERROR });
  }

  if (data) return <Created {...data} />;

  const field = (name: keyof typeof EMPTY) => ({
    name,
    value: values[name],
    onChange: (e: { target: { value: string } }) => setValues((now) => ({ ...now, [name]: e.target.value })),
  });
  return (
    <>
      <div className="page-head">
        <h1>Novo cliente</h1>
      </div>
      <Flash message={message} />
      <form className="card sale-edit" onSubmit={create}>
        <div className="grid-form">
          <label>
            Nome
            <input {...field('name')} required maxLength={120} />
          </label>
          <label>
            Fuso horário
            <input {...field('timezone')} required />
          </label>
          <label>
            ID da conta no Google Ads (opcional)
            <input {...field('adsCustomerId')} inputMode="numeric" placeholder="123-456-7890" />
          </label>
          <label>
            WhatsApp
            <Select
              name="whatsappMode"
              aria-label="WhatsApp"
              className="w-full"
              value={values.whatsappMode}
              onChange={(whatsappMode) => setValues((now) => ({ ...now, whatsappMode }))}
              options={[
                { value: 'baileys', label: 'Conectar por QR code' },
                { value: 'cloud', label: 'API oficial (Cloud API)' },
              ]}
            />
          </label>
        </div>
        <h2 className="section-title">Acesso ao painel</h2>
        <div className="grid-form">
          <label>
            Usuário de login (opcional)
            <input {...field('username')} autoComplete="off" />
          </label>
        </div>
        <p className="muted small">Se preencher o usuário, uma senha provisória é gerada e mostrada uma única vez; o cliente troca por uma própria no primeiro acesso.</p>
        <div className="row">
          <button className="btn btn-primary" type="submit" disabled={busy}>
            Criar cliente
          </button>
          <a className="btn btn-secondary" href="/admin?todos=1">
            Cancelar
          </a>
        </div>
      </form>
    </>
  );
}

function Created({ loja, snippet, login }: CreatedStore) {
  return (
    <>
      <div className="page-head">
        <h1>{`Cliente criado: ${loja.nome}`}</h1>
      </div>
      <section className="card">
        <h2 className="section-title">Snippet para o site</h2>
        <pre className="code">{snippet}</pre>
      </section>
      {login && (
        <section className="card">
          <h2 className="section-title">Login do cliente</h2>
          <dl className="facts">
            <dt>Usuário</dt>
            <dd>{login.username}</dd>
            <dt>Senha</dt>
            <dd>
              <code>{login.password}</code>
            </dd>
          </dl>
          <p className="muted small">Anote agora: a senha não será mostrada de novo.</p>
        </section>
      )}
      <p>
        <a className="btn btn-primary" href={`/admin/c/${loja.id}`}>
          Abrir o cliente
        </a>
      </p>
    </>
  );
}
