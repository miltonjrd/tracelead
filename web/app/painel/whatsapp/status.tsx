'use client';

import { useRouter } from 'next/navigation.js';
import { useActionState, useEffect, useTransition, type FormEvent } from 'react';
import { UNAVAILABLE_MESSAGE, type ScreenModel } from '../../../lib/view.js';
import { connect, disconnect, type ActionState } from './actions.js';

const POLL_MS = 2000;

interface Props {
  model: ScreenModel;
  qrSvg: string | null;
  health: string[];
}

export function WhatsAppStatus({ model, qrSvg, health }: Props) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [connected, connectAction, connecting] = useActionState<ActionState>(connect, {});
  const [disconnected, disconnectAction, disconnecting] = useActionState<ActionState>(disconnect, {});
  const poll = model.kind === 'status' && model.poll;

  // The next question is only scheduled after the previous answer arrived, so slow ones don't pile up.
  useEffect(() => {
    if (!poll || refreshing) return;
    const timer = setTimeout(() => startRefresh(() => router.refresh()), POLL_MS);
    return () => clearTimeout(timer);
  }, [poll, refreshing, router]);

  if (model.kind === 'cloud') {
    return <p>Este cliente usa a Cloud API da Meta, configurada pelo gestor. Não há nada para conectar aqui.</p>;
  }

  const error = model.kind === 'status' && model.state === 'conectado' ? disconnected.error : (connected.error ?? disconnected.error);
  const confirmDisconnect = (e: FormEvent) => {
    if (!window.confirm('Desconectar o WhatsApp? Novos contatos deixam de chegar.')) e.preventDefault();
  };

  return (
    <div id="wa-status">
      {error && <p role="alert">{error}</p>}
      {model.kind === 'unavailable' ? (
        !error && <p role="alert">{UNAVAILABLE_MESSAGE}</p>
      ) : (
        <>
          {health.length > 0 && (
            <div role="alert">
              <strong>Confira a conexão.</strong> O WhatsApp aparece como conectado, mas pode ter parado de receber.
              <ul>{health.map((line) => <li key={line}>{line}</li>)}</ul>
              Se alguém já mandou mensagem e ela não apareceu, desconecte e conecte de novo escaneando o QR code.
            </div>
          )}
          <StateText model={model} />
          {qrSvg && <div role="img" aria-label="QR code para conectar o WhatsApp" dangerouslySetInnerHTML={{ __html: qrSvg }} />}
          {model.connectLabel && (
            <form action={connectAction}>
              <button type="submit" disabled={connecting}>{model.connectLabel}</button>
            </form>
          )}
          {model.state === 'conectado' && (
            <form action={disconnectAction} onSubmit={confirmDisconnect}>
              <button type="submit" disabled={disconnecting}>Desconectar</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

function StateText({ model }: { model: Extract<ScreenModel, { kind: 'status' }> }) {
  switch (model.state) {
    case 'conectado':
      return <p><strong>Conectado</strong> {model.phone}</p>;
    case 'aguardando_qr':
      return (
        <>
          <p>No celular, abra o WhatsApp, vá em <strong>Aparelhos conectados</strong>, toque em <strong>Conectar um aparelho</strong> e aponte a câmera para o código.</p>
          <p>Está lendo isto no celular? Abra este painel no computador ou em outro celular para escanear o código com a câmera do WhatsApp.</p>
        </>
      );
    case 'conectando':
      return <p>Conectando…</p>;
    case 'reconectando':
      return <p><strong>Reconectando…</strong> Tentativa {model.attempt}.</p>;
    case 'qr_expirado':
      return <p>QR expirado.</p>;
    case 'desconectado_logout':
      return <p><strong>Desconectado</strong> Escaneie o QR code para conectar de novo.</p>;
    case 'substituida':
      return <p><strong>Aberto em outro lugar</strong> Este WhatsApp foi aberto em outro servidor e a conexão aqui foi encerrada. Novos contatos não chegam até você reconectar.</p>;
    case 'desconectado':
      return <p><strong>Desconectado</strong> O WhatsApp ainda não está conectado.</p>;
  }
}
