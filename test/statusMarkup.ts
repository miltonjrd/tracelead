// The state of the WhatsApp screen as Next draws it, for the tests that run without a build.
import { createRequire } from 'node:module';
import type { HealthReason } from '../src/services/connectionHealth.js';
import type { SessionStatus } from '../src/services/whatsappSessions.js';
import { StatusBody } from '../web/app/painel/whatsapp/status-body.js';
import { healthLine, screenModel } from '../web/lib/view.js';

// React is the web package's, the same one `status-body.tsx` resolves.
const web = createRequire(new URL('../web/package.json', import.meta.url));
const { createElement } = web('react');
const { renderToStaticMarkup } = web('react-dom/server');

export const modelOf = (mode: 'baileys' | 'cloud', status: SessionStatus) => screenModel(mode, { kind: 'ok', status, lastEventAt: undefined });

export function statusMarkup(mode: 'baileys' | 'cloud', status: SessionStatus, opts: { qrSvg?: string; error?: string; health?: HealthReason[] } = {}): string {
  const idle = { action: () => {}, busy: false };
  const props = { model: modelOf(mode, status), qrSvg: opts.qrSvg ?? null, health: (opts.health ?? []).map(healthLine), error: opts.error, connect: idle, disconnect: idle };
  return renderToStaticMarkup(createElement(StatusBody, props)).replace(/<!-- -->/g, '');
}
