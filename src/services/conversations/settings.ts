import { and, eq, gte, max } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { clients, conversationMessages, CONVERSATION_MODES, type Client, type ConversationMode } from '../../db/schema.js';
import { parseHours, type BusinessHours } from '../../lib/businessHours.js';
import { DAY_MS } from '../../lib/time.js';
import type { ContentStore } from './contentStore.js';
import { wipeClientContent } from './lifecycle.js';

export interface SettingsInput {
  mode?: string;
  /** The "a loja autorizou guardar as conversas" box. */
  consent?: boolean;
  /** The "apagar o conteúdo desta loja" box, needed to leave "Conteúdo". */
  confirmWipe?: boolean;
  /** Business minutes before the unanswered-lead alert, as typed; left out, the stored one stays. */
  alertMinutes?: string;
  /** Seven days, Sunday first; null is a closed day. */
  hours: unknown;
}

export type SettingsResult = { ok: true; wiped: boolean } | { ok: false; error: string };

export const SETTINGS_ERRORS = {
  modo: 'Escolha um modo de análise.',
  semChave: 'Sem a chave CONVERSATION_KEY no servidor não dá para guardar texto e áudio. Defina a chave no .env e reinicie.',
  semAceite: 'Marque que a loja autorizou guardar as conversas para ligar “Conteúdo”.',
  prazo: 'O prazo do alerta vai de 5 a 480 minutos.',
  semConfirmacao: 'Para sair de “Conteúdo” marque que o texto e os áudios guardados desta loja serão apagados.',
} as const;

function parseAlertMinutes(typed: string): number | null {
  const n = /^\d+$/.test(typed.trim()) ? Number(typed) : NaN;
  return n >= 5 && n <= 480 ? n : null;
}

/**
 * Applies the mode and the business hours of a store. Nothing is saved when anything is refused.
 * A new mode counts only for the messages that follow; leaving "Conteúdo" wipes that store's text and audio.
 */
export async function saveConversationSettings(
  db: Db,
  store: ContentStore | null,
  client: Client,
  input: SettingsInput,
  admin: { username: string },
  now = Date.now(),
): Promise<SettingsResult> {
  const mode = (CONVERSATION_MODES as readonly string[]).includes(input.mode ?? '') ? (input.mode as ConversationMode) : null;
  if (!mode) return { ok: false, error: SETTINGS_ERRORS.modo };
  const hours = parseHours(input.hours);
  if (hours instanceof Error) return { ok: false, error: hours.message };

  const alertMinutes = input.alertMinutes === undefined ? client.alertMinutes : parseAlertMinutes(input.alertMinutes);
  if (alertMinutes === null) return { ok: false, error: SETTINGS_ERRORS.prazo };

  const entering = mode === 'content' && client.conversationMode !== 'content';
  const leaving = client.conversationMode === 'content' && mode !== 'content';
  if (mode === 'content' && !store) return { ok: false, error: SETTINGS_ERRORS.semChave };
  if (entering && !input.consent) return { ok: false, error: SETTINGS_ERRORS.semAceite };
  if (leaving && !input.confirmWipe) return { ok: false, error: SETTINGS_ERRORS.semConfirmacao };

  if (leaving) await wipeClientContent({ db, store }, client.id);
  await db
    .update(clients)
    .set({
      conversationMode: mode,
      businessHours: JSON.stringify(hours satisfies BusinessHours),
      alertMinutes,
      ...(entering ? { conversationConsentBy: admin.username, conversationConsentAt: now } : {}),
      ...(mode === 'content' ? {} : { conversationConsentBy: null, conversationConsentAt: null }),
    })
    .where(eq(clients.id, client.id));
  return { ok: true, wiped: leaving };
}

/** What the system screen shows about the recording: the last message and the audios that could not be kept. */
export async function recordingSummary(db: Db, clientId: number, now = Date.now()) {
  const [last] = await db.select({ at: max(conversationMessages.sentAt) }).from(conversationMessages).where(eq(conversationMessages.clientId, clientId));
  const unavailable = await db
    .select({ id: conversationMessages.id })
    .from(conversationMessages)
    .where(
      and(
        eq(conversationMessages.clientId, clientId),
        eq(conversationMessages.kind, 'audio'),
        eq(conversationMessages.content, 'indisponivel'),
        gte(conversationMessages.sentAt, now - 7 * DAY_MS),
      ),
    );
  return { lastMessageAt: last?.at ?? null, unavailableAudios: unavailable.length };
}

/** Reads the seven day rows of the hours form: `inicio_N`, `fim_N` and `fechado_N`, with N = 0 for Sunday. */
export function hoursFromForm(body: Record<string, string | undefined>): unknown {
  return Array.from({ length: 7 }, (_, i) => (body[`fechado_${i}`] ? null : { start: body[`inicio_${i}`] ?? '', end: body[`fim_${i}`] ?? '' }));
}
