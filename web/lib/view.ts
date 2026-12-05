import { formatPhone } from '../../src/lib/format.js';
import type { HealthReason } from '../../src/services/connectionHealth.js';
import type { SessionStatus } from '../../src/services/whatsappSessions.js';
import type { WorkerReply } from './worker.js';

export const UNAVAILABLE_MESSAGE = 'Não foi possível consultar o WhatsApp. Tente de novo em instantes.';

type State = SessionStatus['state'];

const IN_PROGRESS = new Set<State>(['conectando', 'aguardando_qr', 'reconectando']);

const CONNECT_LABEL: Partial<Record<State, string>> = {
  desconectado: 'Conectar WhatsApp',
  desconectado_logout: 'Conectar WhatsApp',
  qr_expirado: 'Gerar novo QR',
  substituida: 'Reconectar WhatsApp',
};

export type ScreenModel =
  | { kind: 'cloud' }
  /** The worker gave no answer; the screen keeps asking until it does. */
  | { kind: 'unavailable'; poll: true }
  | {
      kind: 'status';
      state: State;
      /** True while the screen has to ask again by itself. */
      poll: boolean;
      connectLabel: string | null;
      phone: string;
      attempt: number;
    };

/** What the screen shows. The QR string stays out: only its drawing reaches the browser. */
export function screenModel(mode: 'baileys' | 'cloud', reply: WorkerReply | null): ScreenModel {
  if (mode === 'cloud') return { kind: 'cloud' };
  if (reply?.kind !== 'ok') return { kind: 'unavailable', poll: true };
  const { status } = reply;
  return {
    kind: 'status',
    state: status.state,
    poll: IN_PROGRESS.has(status.state),
    connectLabel: CONNECT_LABEL[status.state] ?? null,
    phone: status.state === 'conectado' && status.phone ? formatPhone(status.phone) : '',
    attempt: status.state === 'reconectando' ? status.attempt : 0,
  };
}

export function healthLine(r: HealthReason): string {
  return r.kind === 'silencio'
    ? `Nenhuma mensagem chegou há ${r.hours} h, mas houve ${r.clicks} ${r.clicks === 1 ? 'clique' : 'cliques'} no WhatsApp nesse período.`
    : `${r.clicks} cliques no WhatsApp nas últimas 24 h e nenhuma mensagem recebida.`;
}
