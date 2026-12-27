// @jsxRuntime automatic
import { WHATSAPP_TAB } from '../../../src/lib/format.js';

/** Where the line leads: the chat on WhatsApp Web (the panel) or the conversation in the app (the admin). */
type Chat = { whatsapp: string; conversa?: never } | { conversa: string; whatsapp?: never };

/** Name (or number), the number when it is not already the name, the wait, and the link to the chat. */
export function LeadLine({ quem, telefone, espera, whatsapp, conversa }: { quem: string; telefone: string; espera: string } & Chat) {
  return (
    <>
      <span>
        <strong>{quem}</strong>
        {telefone !== quem && <>{' '}<span className="phone">{telefone}</span></>} <span className="muted">{espera}</span>
      </span>
      {conversa !== undefined ? (
        <a className="btn btn-secondary btn-small" href={conversa}>
          Abrir conversa
        </a>
      ) : (
        // A named target, without noopener, so every link lands on the same WhatsApp Web tab.
        <a className="btn btn-secondary btn-small" href={whatsapp} target={WHATSAPP_TAB}>
          Abrir no WhatsApp
        </a>
      )}
    </>
  );
}
