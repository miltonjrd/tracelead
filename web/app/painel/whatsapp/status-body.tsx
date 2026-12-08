// @jsxRuntime automatic
import type { FormEvent } from 'react';
import { UNAVAILABLE_MESSAGE, type ScreenModel } from '../../../lib/view.js';

export interface StatusBodyProps {
  model: ScreenModel;
  qrSvg: string | null;
  health: string[];
  error?: string;
  connect: { action: (form: FormData) => void; busy: boolean };
  disconnect: { action: () => void; busy: boolean; onSubmit?: (e: FormEvent) => void };
}

/** Each state of the connection, with the classes, badges and texts of the Fastify screen. */
export function StatusBody({ model, qrSvg, health, error, connect, disconnect }: StatusBodyProps) {
  if (model.kind === 'cloud') {
    return (
      <div id="wa-status">
        <p>Este cliente usa a Cloud API da Meta, configurada pelo gestor. Não há nada para conectar aqui.</p>
      </div>
    );
  }
  return (
    <div id="wa-status">
      {error && <Failure text={error} />}
      {model.kind === 'unavailable' ? (
        !error && <Failure text={UNAVAILABLE_MESSAGE} />
      ) : (
        <>
          {health.length > 0 && (
            <div className="flash flash-erro" role="alert">
              <strong>Confira a conexão.</strong> O WhatsApp aparece como conectado, mas pode ter parado de receber.
              <ul>
                {health.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              Se alguém já mandou mensagem e ela não apareceu, desconecte e conecte de novo escaneando o QR code.
            </div>
          )}
          <StateText model={model} />
          {/* The drawing comes from the server, made by `qrcode` from the worker's code. */}
          {qrSvg && <div className="qr" role="img" aria-label="QR code para conectar o WhatsApp" dangerouslySetInnerHTML={{ __html: qrSvg }} />}
          {model.connectLabel && (
            <form action={connect.action}>
              <button className="btn btn-primary" type="submit" disabled={connect.busy}>
                {model.connectLabel}
              </button>
            </form>
          )}
          {model.state === 'conectado' && (
            <form action={disconnect.action} onSubmit={disconnect.onSubmit}>
              <button className="btn btn-secondary" type="submit" disabled={disconnect.busy}>
                Desconectar
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

function Failure({ text }: { text: string }) {
  return (
    <p className="flash flash-erro" role="alert">
      {text}
    </p>
  );
}

const Badge = ({ kind, text }: { kind: 'ok' | 'warn' | 'error'; text: string }) => <span className={`badge badge-${kind}`}>{text}</span>;

function StateText({ model }: { model: Extract<ScreenModel, { kind: 'status' }> }) {
  switch (model.state) {
    case 'conectado':
      return (
        <p>
          <Badge kind="ok" text="Conectado" /> {model.phone}
        </p>
      );
    case 'aguardando_qr':
      return (
        <>
          <p>
            No celular, abra o WhatsApp, vá em <strong>Aparelhos conectados</strong>, toque em <strong>Conectar um aparelho</strong> e aponte a câmera para o código.
          </p>
          <p className="qr-hint">Está lendo isto no celular? Abra este painel no computador ou em outro celular para escanear o código com a câmera do WhatsApp.</p>
        </>
      );
    case 'conectando':
      return <p>Conectando…</p>;
    case 'reconectando':
      return (
        <p>
          <Badge kind="warn" text="Reconectando…" /> Tentativa {model.attempt}.
        </p>
      );
    case 'qr_expirado':
      return <p>QR expirado.</p>;
    case 'desconectado_logout':
      return (
        <p>
          <Badge kind="error" text="Desconectado" /> Escaneie o QR code para conectar de novo.
        </p>
      );
    case 'substituida':
      return (
        <p>
          <Badge kind="error" text="Aberto em outro lugar" /> Este WhatsApp foi aberto em outro servidor e a conexão aqui foi encerrada. Novos contatos não chegam até você reconectar.
        </p>
      );
    case 'desconectado':
      return (
        <p>
          <Badge kind="error" text="Desconectado" /> O WhatsApp ainda não está conectado.
        </p>
      );
  }
}
