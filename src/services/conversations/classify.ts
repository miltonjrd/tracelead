import { normalizeMessageContent, type WAMessage } from 'baileys';
import type { MessageKind } from '../../db/schema.js';

export type Classified = { skip: true } | { skip?: false; kind: MessageKind; text: string | null; audioSeconds: number | null };

// Things that are not something a person wrote: reactions, edits/deletes (handled from their own events) and plumbing.
const NOT_A_MESSAGE = new Set(['reactionMessage', 'protocolMessage', 'senderKeyDistributionMessage', 'messageContextInfo']);

const text = (kind: MessageKind, value: string | null | undefined): Classified => ({ kind, text: value ?? null, audioSeconds: null });

/**
 * What kind of message this is and the text (or caption) it carries. Reactions, protocol messages and
 * system stubs come back as `skip`: they never become part of a conversation.
 */
export function classifyMessage(m: WAMessage): Classified {
  if (m.messageStubType) return { skip: true };
  const c = normalizeMessageContent(m.message);
  if (!c) return { skip: true };

  if (c.conversation != null) return text('texto', c.conversation);
  if (c.extendedTextMessage) return text('texto', c.extendedTextMessage.text);
  if (c.buttonsResponseMessage) return text('texto', c.buttonsResponseMessage.selectedDisplayText);
  if (c.listResponseMessage) return text('texto', c.listResponseMessage.title);
  if (c.templateButtonReplyMessage) return text('texto', c.templateButtonReplyMessage.selectedDisplayText);
  if (c.audioMessage) {
    const seconds = Number(c.audioMessage.seconds);
    return { kind: 'audio', text: null, audioSeconds: Number.isFinite(seconds) && seconds >= 0 ? seconds : null };
  }
  if (c.imageMessage) return text('imagem', c.imageMessage.caption);
  if (c.videoMessage) return text('video', c.videoMessage.caption);
  if (c.ptvMessage) return text('video', null);
  if (c.documentMessage) return text('documento', c.documentMessage.caption);
  if (c.stickerMessage) return text('figurinha', null);

  const real = Object.entries(c).some(([key, value]) => !NOT_A_MESSAGE.has(key) && value != null);
  return real ? text('outro', null) : { skip: true };
}
