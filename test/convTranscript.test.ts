import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import { recordMessage } from '../src/services/conversations/recorder.js';
import { exportTranscript } from '../src/services/conversations/transcript.js';

const NOW = Date.UTC(2026, 10, 23, 15, 0, 0);
const DAY = 86_400_000;

test('exportTranscript: traz só as conversas dos últimos dias, em ordem de horário, com o texto e o áudio decifrados', async () => {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: 'content' }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-tr-'));
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const deps = { db, log: { info() {}, warn() {}, error() {} }, content: { store, downloadAudio: async () => Buffer.from('som-aberto') } };
  let n = 0;
  const send = async (phone: string, message: object, at: number, fromMe = false) => {
    n++;
    const m = { key: { remoteJid: `${phone}@s.whatsapp.net`, id: `M${n}` }, messageTimestamp: Math.floor(at / 1000), message } as WAMessage;
    await recordMessage(deps, client, m, phone, { fromMe, hasRef: false, oldChat: async () => false });
  };
  await send('5511911110000', { conversation: 'conversa velha' }, NOW - 5 * DAY);
  await send('5511922220000', { conversation: 'oi, quanto custa?' }, NOW - 2 * DAY);
  await send('5511922220000', { conversation: 'R$ 50 o par' }, NOW - 2 * DAY + 60_000, true);
  await send('5511922220000', { audioMessage: { seconds: 4 } }, NOW - 2 * DAY + 120_000);

  const saved: string[] = [];
  const r = await exportTranscript(db, store, client, NOW - 3 * DAY, (c, m, bytes) => {
    saved.push(bytes.toString());
    return `audio-${c}-${m}.ogg`;
  });
  assert.equal(r.conversations, 1);
  assert.ok(!r.text.includes('conversa velha'));
  const lines = r.text.split('\n').filter((l) => l.startsWith('['));
  assert.equal(lines.length, 3);
  assert.match(lines[0]!, /CLIENTE: oi, quanto custa\?/);
  assert.match(lines[1]!, /LOJA   : R\$ 50 o par/);
  assert.match(lines[2]!, /CLIENTE: \[áudio 4s\] -> audio-\d+-\d+\.ogg/);
  assert.deepEqual(saved, ['som-aberto']);
  store.close();
});
