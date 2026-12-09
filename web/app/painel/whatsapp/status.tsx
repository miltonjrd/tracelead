'use client';

import { useRouter } from 'next/navigation.js';
import { useActionState, useEffect, useTransition, type FormEvent } from 'react';
import type { ScreenModel } from '../../../lib/view.js';
import { useRestored } from '../restored.js';
import { connect, disconnect, type ActionState } from './actions.js';
import { StatusBody } from './status-body.js';

const POLL_MS = 2000;

interface Props {
  model: ScreenModel;
  qrSvg: string | null;
  health: string[];
}

export function WhatsAppStatus({ model, qrSvg, health }: Props) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [connected, connectAction, connecting] = useActionState<ActionState, FormData>(connect, {});
  const [disconnected, disconnectAction, disconnecting] = useActionState<ActionState>(disconnect, {});
  useRestored(model, () => router.refresh());
  const poll = model.kind !== 'cloud' && model.poll;

  // The next question is only scheduled after the previous answer arrived, so slow ones don't pile up.
  useEffect(() => {
    if (!poll || refreshing) return;
    const timer = setTimeout(() => startRefresh(() => router.refresh()), POLL_MS);
    return () => clearTimeout(timer);
  }, [poll, refreshing, router]);

  const error = model.kind === 'status' && model.state === 'conectado' ? disconnected.error : (connected.error ?? disconnected.error);
  const confirmDisconnect = (e: FormEvent) => {
    if (!window.confirm('Desconectar o WhatsApp? Novos contatos deixam de chegar.')) e.preventDefault();
  };

  return (
    <StatusBody
      model={model}
      qrSvg={qrSvg}
      health={health}
      error={error}
      connect={{ action: connectAction, busy: connecting }}
      disconnect={{ action: disconnectAction, busy: disconnecting, onSubmit: confirmDisconnect }}
    />
  );
}
