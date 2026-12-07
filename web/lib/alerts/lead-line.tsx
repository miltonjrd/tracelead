// @jsxRuntime automatic
import { WHATSAPP_TAB } from '../../../src/lib/format.js';

/** Name (or number), the number when it is not already the name, the wait, and the link to the chat on WhatsApp Web. */
export function LeadLine({ quem, telefone, whatsapp, espera }: { quem: string; telefone: string; whatsapp: string; espera: string }) {
  return (
    <>
      <span>
        <strong>{quem}</strong>
        {telefone !== quem && <>{' '}<span className="phone">{telefone}</span></>} <span className="muted">{espera}</span>
      </span>
      {/* A named target, without noopener, so every link lands on the same WhatsApp Web tab. */}
      <a className="btn btn-secondary btn-small" href={whatsapp} target={WHATSAPP_TAB}>
        Abrir no WhatsApp
      </a>
    </>
  );
}
