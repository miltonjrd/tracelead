'use server';

import { refresh } from 'next/cache.js';
import { config } from '../../../lib/db.js';
import { requireStore } from '../../../lib/session.js';
import { askWorker, type WorkerCommand } from '../../../lib/worker.js';

export interface ActionState {
  error?: string;
}

// Neither action takes input: the store comes from the session alone.
async function command(name: WorkerCommand): Promise<ActionState> {
  const client = await requireStore();
  if (client.whatsappMode !== 'baileys') return {};
  const reply = await askWorker(config().internalApi, client.id, name);
  refresh();
  // A worker that is down shows in the refreshed screen itself, and leaves no message behind when it returns.
  return reply.kind === 'limit' ? { error: reply.message } : {};
}

export async function connect(): Promise<ActionState> {
  return command('conectar');
}

export async function disconnect(): Promise<ActionState> {
  return command('desconectar');
}
