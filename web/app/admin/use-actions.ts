'use client';
import { useState } from 'react';
import { NETWORK_ERROR } from '../painel/use-contacts.js';
import type { Message } from './flash.js';
import { send, type Reply } from './send.js';

/**
 * The writes of a screen: each control waits for its own answer, and the answer becomes the message
 * of the screen. A write is never asked again on its own.
 */
export function useActions() {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<Message | null>(null);

  /** Null when the screen is on its way to the login. */
  async function run(key: string, path: string, body: object): Promise<Reply | null> {
    setBusy((now) => new Set(now).add(key));
    setMessage(null);
    const reply = await send(path, body);
    if (!reply) return null;
    setBusy((now) => new Set([...now].filter((other) => other !== key)));
    // A rule that refused has its own sentence; anything else is a write that did not happen.
    const refused = (reply.status === 422 || reply.status === 404) && !reply.body.lojas;
    // A backup or a sync that ran and failed is a 200 with its own sentence in `erro`.
    if (reply.status === 200) setMessage(reply.body.erro ? { kind: 'erro', text: reply.body.erro } : { kind: 'ok', text: reply.body.mensagem });
    else setMessage({ kind: 'erro', text: refused ? reply.body.erro : NETWORK_ERROR });
    return reply;
  }

  return { busy, message, run };
}
