import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SessionStatus } from '../src/services/whatsappSessions.js';
import { modelOf, statusMarkup } from './statusMarkup.js';

const render = (status: SessionStatus, opts?: Parameters<typeof statusMarkup>[2]) => statusMarkup('baileys', status, opts);
/** True while the screen asks again by itself, every 2 s. */
const polls = (status: SessionStatus) => {
  const model = modelOf('baileys', status);
  return model.kind !== 'cloud' && model.poll;
};
const button = (label: string) => new RegExp(`<button class="btn btn-[a-z]+" type="submit"[^>]*>${label}</button>`);

test('tela de conexão mostra cada estado', () => {
  const off = render({ state: 'desconectado' });
  assert.match(off, button('Receber código'));
  assert.match(off, button('Conectar com QR code'));
  assert.match(off, /<form/);
  assert.equal(polls({ state: 'desconectado' }), false, 'parado não consulta o servidor');

  assert.match(render({ state: 'conectando' }), /Conectando/);
  assert.equal(polls({ state: 'conectando' }), true);

  const qr = render({ state: 'aguardando_qr', qr: 'X' }, { qrSvg: '<svg id="qr-fake"></svg>' });
  assert.match(qr, /<div class="qr"[^>]*><svg id="qr-fake"><\/svg><\/div>/);
  assert.match(qr, /Aparelhos conectados/);
  assert.equal(polls({ state: 'aguardando_qr', qr: 'X' }), true);

  const ok = render({ state: 'conectado', phone: '+5511999990000' });
  assert.match(ok, /Conectado/);
  assert.match(ok, /\(11\) 99999-0000/);
  assert.match(ok, button('Desconectar'));
  assert.equal(polls({ state: 'conectado', phone: '+5511999990000' }), false, 'conectado não consulta o servidor');

  const expired = render({ state: 'qr_expirado' });
  assert.match(expired, /QR expirado/);
  assert.match(expired, button('Receber código'));
  assert.match(expired, button('Conectar com QR code'));

  const retrying = render({ state: 'reconectando', attempt: 3 });
  assert.match(retrying, /Reconectando/);
  assert.match(retrying, /Tentativa 3/);

  const loggedOut = render({ state: 'desconectado_logout' });
  assert.match(loggedOut, /Desconectado/);
  assert.match(loggedOut, /Conecte de novo, com o código ou com o QR code/);
  assert.match(loggedOut, button('Receber código'));
  assert.match(loggedOut, button('Conectar com QR code'));

  const limit = render({ state: 'desconectado' }, { error: 'Limite de conexões atingido' });
  assert.match(limit, /role="alert">Limite de conexões atingido/);

  const cloud = statusMarkup('cloud', { state: 'desconectado' });
  assert.match(cloud, /Cloud API da Meta/);
  assert.doesNotMatch(cloud, /<button/);
});
