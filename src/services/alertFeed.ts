import { formatPhone, whatsappWebLink } from '../lib/format.js';
import type { Client } from '../db/schema.js';
import { formatSpan } from '../views/conversations.js';
import type { OverdueLead } from './waits.js';

export const FEED_URL = '/painel/sem-resposta';

const who = (l: OverdueLead) => l.name ?? formatPhone(l.phone);

/** What the browser polls: the block ready to show, and the texts of each wait's desktop notification. */
export function alertFeed(leads: OverdueLead[], connected: boolean, now: number) {
  return {
    connected,
    count: leads.length,
    /** The leads the screen draws; "ate" is what dismissing sends back. */
    leads: leads.map((l) => ({ contactId: l.contactId, quem: who(l), telefone: formatPhone(l.phone), whatsapp: whatsappWebLink(l.phone), espera: formatSpan(now - l.startAt), ate: l.lastClientAt })),
    items: leads.map((l) => ({ key: `${l.contactId}:${l.startAt}`, title: 'Lead sem resposta', body: `${who(l)} espera há ${formatSpan(now - l.startAt)}` })),
    /** "{n}" is how many of them are new to this browser. */
    summaryTitle: '{n} leads sem resposta',
  };
}

export function noAlertReason(client: Client): string {
  const reasons = [client.whatsappMode === 'cloud' ? 'modo Cloud API' : '', client.conversationMode === 'off' ? 'análise de conversas em “Desligado”' : ''];
  return reasons.filter(Boolean).join(' e ');
}
