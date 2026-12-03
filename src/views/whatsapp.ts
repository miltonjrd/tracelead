import { html, type SafeHtml } from '../lib/html.js';
import { healthText, type HealthReason } from '../services/connectionHealth.js';

/** Explains why a "connected" WhatsApp looks deaf, and what to do about it. */
export function healthNote(reasons: HealthReason[] | undefined): SafeHtml | '' {
  return healthLinesNote(reasons?.map(healthText));
}

export function healthLinesNote(lines: string[] | undefined): SafeHtml | '' {
  if (!lines?.length) return '';
  return html`<div class="flash flash-erro" role="alert"><strong>Confira a conexão.</strong> O WhatsApp aparece como conectado, mas pode ter parado de receber.
    <ul>${lines.map((line) => html`<li>${line}</li>`)}</ul>
    Se alguém já mandou mensagem e ela não apareceu, desconecte e conecte de novo escaneando o QR code.</div>`;
}
