import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { classifyMessage } from '../src/services/conversations/classify.js';

const wrap = (message: unknown, extra: object = {}): WAMessage =>
  ({ key: { remoteJid: '5511988887777@s.whatsapp.net', id: 'X' }, messageTimestamp: 1, message, ...extra }) as WAMessage;

test('classificador: texto simples, estendido e legenda de imagem devolvem o texto', () => {
  assert.deepEqual(classifyMessage(wrap({ conversation: 'oi' })), { kind: 'texto', text: 'oi', audioSeconds: null });
  assert.deepEqual(classifyMessage(wrap({ extendedTextMessage: { text: 'veja https://x.com' } })), { kind: 'texto', text: 'veja https://x.com', audioSeconds: null });
  assert.deepEqual(classifyMessage(wrap({ imageMessage: { caption: 'o modelo azul' } })), { kind: 'imagem', text: 'o modelo azul', audioSeconds: null });
  assert.deepEqual(classifyMessage(wrap({ imageMessage: {} })), { kind: 'imagem', text: null, audioSeconds: null }, 'sem legenda');
  assert.deepEqual(classifyMessage(wrap({ listResponseMessage: { title: 'Opção 2' } })), { kind: 'texto', text: 'Opção 2', audioSeconds: null });
});

test('classificador: nota de voz e áudio comum devolvem audio e os segundos', () => {
  assert.deepEqual(classifyMessage(wrap({ audioMessage: { ptt: true, seconds: 12 } })), { kind: 'audio', text: null, audioSeconds: 12 });
  assert.deepEqual(classifyMessage(wrap({ audioMessage: { ptt: false, seconds: 95 } })), { kind: 'audio', text: null, audioSeconds: 95 });
  assert.deepEqual(classifyMessage(wrap({ audioMessage: {} })), { kind: 'audio', text: null, audioSeconds: null }, 'sem duração');
});

test('classificador: imagem, vídeo, documento e figurinha devolvem só o tipo', () => {
  assert.equal(classifyMessage(wrap({ videoMessage: { caption: 'olha' } })).skip, undefined);
  assert.deepEqual(classifyMessage(wrap({ videoMessage: { caption: 'olha' } })), { kind: 'video', text: 'olha', audioSeconds: null });
  assert.deepEqual(classifyMessage(wrap({ documentMessage: { caption: 'orçamento', fileName: 'o.pdf' } })), { kind: 'documento', text: 'orçamento', audioSeconds: null });
  assert.deepEqual(classifyMessage(wrap({ stickerMessage: {} })), { kind: 'figurinha', text: null, audioSeconds: null });
  assert.deepEqual(classifyMessage(wrap({ locationMessage: { degreesLatitude: 1 } })), { kind: 'outro', text: null, audioSeconds: null });
});

test('classificador: reação, protocolo, stub e mensagem vazia viram skip', () => {
  assert.deepEqual(classifyMessage(wrap({ reactionMessage: { text: '👍' } })), { skip: true });
  assert.deepEqual(classifyMessage(wrap({ protocolMessage: { type: 0 } })), { skip: true });
  assert.deepEqual(classifyMessage(wrap({ senderKeyDistributionMessage: {} })), { skip: true });
  assert.deepEqual(classifyMessage(wrap({ conversation: 'oi' }, { messageStubType: 2 })), { skip: true }, 'stub do sistema');
  assert.deepEqual(classifyMessage(wrap(undefined)), { skip: true });
  assert.deepEqual(classifyMessage(wrap({ messageContextInfo: {} })), { skip: true });
});

test('classificador: mensagem efêmera, visualização única e documento com legenda são abertos', () => {
  assert.deepEqual(classifyMessage(wrap({ ephemeralMessage: { message: { extendedTextMessage: { text: 'some em 7 dias' } } } })), {
    kind: 'texto',
    text: 'some em 7 dias',
    audioSeconds: null,
  });
  assert.deepEqual(classifyMessage(wrap({ viewOnceMessage: { message: { imageMessage: { caption: 'só uma vez' } } } })), {
    kind: 'imagem',
    text: 'só uma vez',
    audioSeconds: null,
  });
  assert.deepEqual(classifyMessage(wrap({ documentWithCaptionMessage: { message: { documentMessage: { caption: 'contrato' } } } })), {
    kind: 'documento',
    text: 'contrato',
    audioSeconds: null,
  });
});
