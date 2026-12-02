import { html, type SafeHtml } from '../lib/html.js';
import type { HealthReason } from '../services/connectionHealth.js';

/** Explains why a "connected" WhatsApp looks deaf, and what to do about it. */
export function healthNote(reasons: HealthReason[] | undefined): SafeHtml | '' {
  if (!reasons?.length) return '';
  const lines = reasons.map((r) =>
    r.kind === 'silencio'
      ? html`<li>Nenhuma mensagem chegou há ${r.hours} h, mas houve ${r.clicks} ${r.clicks === 1 ? 'clique' : 'cliques'} no WhatsApp nesse período.</li>`
      : html`<li>${r.clicks} cliques no WhatsApp nas últimas 24 h e nenhuma mensagem recebida.</li>`,
  );
  return html`<div class="flash flash-erro" role="alert"><strong>Confira a conexão.</strong> O WhatsApp aparece como conectado, mas pode ter parado de receber.
    <ul>${lines}</ul>
    Se alguém já mandou mensagem e ela não apareceu, desconecte e conecte de novo escaneando o QR code.</div>`;
}
