'use server';

import { refresh } from 'next/cache.js';
import { pairingPhone } from '../../../../src/lib/brPhone.js';
import { config } from '../../../lib/db.js';
import { requireStore } from '../../../lib/session.js';
import { PHONE_HELP } from '../../../lib/view.js';
import { askWorker, type WorkerCommand } from '../../../lib/worker.js';

export interface ActionState {
  error?: string;
}

async function command(name: WorkerCommand, telefone?: string): Promise<ActionState> {
  const client = await requireStore();
  if (client.whatsappMode !== 'baileys') return {};
  const reply = await askWorker(config().internalApi, client.id, name, telefone);
  refresh();
  // A worker that is down shows in the refreshed screen itself, and leaves no message behind when it returns.
  return reply.kind === 'limit' ? { error: reply.message } : {};
}

/** The store's number comes from the form, only when it asked for a code (`modo=codigo`); the store itself comes from the session. */
export async function connect(_previous: ActionState, form: FormData): Promise<ActionState> {
  if (form.get('modo') !== 'codigo') return command('conectar');
  const telefone = pairingPhone(form.get('telefone'));
  if (!telefone) return { error: PHONE_HELP };
  return command('conectar', telefone);
}

export async function disconnect(): Promise<ActionState> {
  return command('desconectar');
}
