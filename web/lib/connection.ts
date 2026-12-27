import type { Db } from '../../src/db/client.js';
import type { Client } from '../../src/db/schema.js';
import { connectionHealth } from '../../src/services/connectionHealth.js';
import { UNAVAILABLE_MESSAGE } from './view.js';
import type { WorkerReply } from './worker.js';

export interface ConnectionChip {
  tone: 'ok' | 'warn' | 'error';
  label: string;
}

/** The chip in the header; without an answer of the worker it says so and claims nothing about the connection. */
export async function connectionChip(db: Db, client: Client, reply: WorkerReply): Promise<ConnectionChip> {
  if (reply.kind !== 'ok') return { tone: 'warn', label: UNAVAILABLE_MESSAGE };
  const { status } = reply;
  switch (status.state) {
    case 'conectado': {
      const health = await connectionHealth(db, client, status, reply.lastEventAt);
      return health.length ? { tone: 'warn', label: 'WhatsApp sem receber? Confira' } : { tone: 'ok', label: 'WhatsApp conectado' };
    }
    case 'conectando':
    case 'reconectando':
    case 'aguardando_qr':
    case 'aguardando_codigo':
      return { tone: 'warn', label: 'WhatsApp conectando…' };
    default:
      return { tone: 'error', label: 'WhatsApp desconectado' };
  }
}
