import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SessionStatus } from '../../src/services/whatsappSessions.js';
import { screenModel } from '../../web/lib/view.js';

test('a tela só consulta de novo com a conexão em andamento, e o QR não vai no modelo', () => {
  const statuses: SessionStatus[] = [
    { state: 'desconectado' }, { state: 'conectando' }, { state: 'aguardando_qr', qr: 'QR-X' }, { state: 'qr_expirado' },
    { state: 'conectado', phone: '+5511999990000' }, { state: 'reconectando', attempt: 2 }, { state: 'desconectado_logout' }, { state: 'substituida' },
  ];
  const models = statuses.map((status) => screenModel('baileys', { kind: 'ok', status, lastEventAt: undefined }));
  assert.deepEqual(
    models.flatMap((m) => (m.kind === 'status' && m.poll ? [m.state] : [])),
    ['conectando', 'aguardando_qr', 'reconectando'],
  );
  assert.deepEqual(
    models.map((m) => (m.kind === 'status' ? m.connectLabel : '')),
    ['Conectar WhatsApp', null, null, 'Gerar novo QR', null, null, 'Conectar WhatsApp', 'Reconectar WhatsApp'],
  );
  assert.doesNotMatch(JSON.stringify(models), /QR-X/);
});

test('sem resposta do worker a tela continua consultando', () => {
  assert.deepEqual(screenModel('baileys', { kind: 'unavailable' }), { kind: 'unavailable', poll: true });
});
