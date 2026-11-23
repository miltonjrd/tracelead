import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from 'baileys';
import { eq } from 'drizzle-orm';
import { openDb } from '../src/db/client.js';
import { clients, contacts, conversationMessages, type ConversationMode } from '../src/db/schema.js';
import { createClient } from '../src/services/accounts.js';
import { processUpsert } from '../src/services/baileysInbound.js';
import { openContentStore } from '../src/services/conversations/contentStore.js';
import type { HistoryProbe } from '../src/services/historyProbe.js';
import { handleInboundMessage } from '../src/services/tracking.js';

const PHONE = '5511988887777';
const now = Date.now();
const H = 3_600_000;
const DAY = 24 * H;

const msg = (id: string, ts: number, text: string, fromMe = false): WAMessage =>
  ({ key: { remoteJid: `${PHONE}@s.whatsapp.net`, fromMe, id }, pushName: 'Maria', messageTimestamp: Math.floor(ts / 1000), message: { conversation: text } }) as WAMessage;

const day = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const WINDOW = { from: day(now - 3 * DAY), until: day(now - 1 * DAY) };

async function setup(
  mode: ConversationMode,
  opts: { contact?: boolean; past?: WAMessage[] | null; arrived?: number; window?: typeof WINDOW | null } = {},
) {
  const db = openDb(':memory:');
  const created = await createClient(db, { name: 'Loja' });
  await db.update(clients).set({ conversationMode: mode }).where(eq(clients.id, created.id));
  const client = (await db.query.clients.findFirst({ where: eq(clients.id, created.id) }))!;
  if (opts.contact ?? true) await handleInboundMessage(db, client, { from: PHONE, name: 'Maria', timestamp: opts.arrived ?? now - 2 * DAY, ref: null });
  const dir = mkdtempSync(join(tmpdir(), 'tracelead-bf-'));
  const store = openContentStore({ dbPath: join(dir, 'c.db'), audioDir: join(dir, 'audio'), key: randomBytes(32) });
  const content = { store, downloadAudio: async () => null as never, backfill: opts.window === null ? undefined : (opts.window ?? WINDOW) };
  let asked = 0;
  const probe: HistoryProbe = async () => 'nova';
  probe.earlier = async () => (asked++, opts.past === undefined ? [] : opts.past);
  const warns: string[] = [];
  const log = { info() {}, warn: (o: object) => void warns.push((o as { reason?: string }).reason ?? ''), error() {} };
  const run = (messages: WAMessage[]) => processUpsert(db, client, { type: 'notify', messages }, async () => null, log, now, probe, content);
  const rows = async () => (await db.select().from(conversationMessages).orderBy(conversationMessages.sentAt)).map((r) => r.waId);
  const text = (id: string) => store.getText(Number(id));
  return { db, store, run, rows, asked: () => asked, warns, text };
}

test('o passado de um contato entra na conversa, do mais antigo ao mais novo, só o que veio desde o início da janela', async () => {
  const s = await setup('content', {
    past: [msg('P3', now - 1 * H, 'e o prazo?'), msg('P2', now - 2 * H, 'R$ 50', true), msg('P1', now - 2 * DAY, 'quanto custa?'), msg('OLD', now - 5 * DAY, 'antes da janela')],
  });
  await s.run([msg('N1', now, 'oi de novo')]);
  assert.deepEqual(await s.rows(), ['P1', 'P2', 'P3', 'N1']);
  const stored = await s.db.select().from(conversationMessages).orderBy(conversationMessages.sentAt);
  assert.deepEqual(stored.map((r) => r.sender), ['cliente', 'loja', 'cliente', 'cliente']);
  assert.deepEqual(stored.map((r) => s.text(String(r.id))), ['quanto custa?', 'R$ 50', 'e o prazo?', 'oi de novo']);
});

test('o passado só é pedido uma vez por conversa', async () => {
  const s = await setup('content', { past: [msg('P1', now - H, 'oi')] });
  await s.run([msg('N1', now - 60_000, 'a')]);
  await s.run([msg('N2', now, 'b')]);
  assert.equal(s.asked(), 1);
  assert.deepEqual(await s.rows(), ['P1', 'N1', 'N2']);
});

test('fora do modo Conteúdo o passado não é pedido', async () => {
  for (const mode of ['off', 'metrics'] as const) {
    const s = await setup(mode, { past: [msg('P1', now - H, 'oi')] });
    await s.run([msg('N1', now, 'a')]);
    assert.equal(s.asked(), 0, mode);
    assert.deepEqual(await s.rows(), mode === 'off' ? [] : ['N1']);
  }
});

test('quem não é contato não tem o passado trazido', async () => {
  const s = await setup('content', { contact: false, past: [msg('P1', now - H, 'oi')] });
  await s.run([msg('N1', now, 'a', true)]);
  assert.equal(s.asked(), 0);
  assert.deepEqual(await s.rows(), ['N1']);
});

test('se o celular não responde, a mensagem nova é registrada mesmo assim e o aviso fica no log', async () => {
  const s = await setup('content', { past: null });
  await s.run([msg('N1', now, 'a')]);
  assert.deepEqual(await s.rows(), ['N1']);
  assert.deepEqual(s.warns, ['passado-sem-resposta']);
  assert.equal((await s.db.select().from(contacts)).length, 1);
});

test('número limpo ou ignorado não recebe o passado de volta', async () => {
  const s = await setup('content', { past: [msg('P1', now - H, 'oi')] });
  const { conversationBlocks } = await import('../src/db/schema.js');
  await s.db.insert(conversationBlocks).values({ clientId: 1, phone: `+${PHONE}`, kind: 'ignorada', createdAt: now });
  await s.run([msg('N1', now, 'a')]);
  assert.deepEqual(await s.rows(), []);
});

test('sem a janela configurada, nada é puxado, nunca', async () => {
  const s = await setup('content', { window: null, past: [msg('P1', now - H, 'oi')] });
  await s.run([msg('N1', now, 'a')]);
  assert.equal(s.asked(), 0);
  assert.deepEqual(await s.rows(), ['N1']);
});

test('contato que chegou fora da janela não tem o passado trazido', async () => {
  const s = await setup('content', { arrived: now - 10 * DAY, past: [msg('P1', now - H, 'oi')] });
  await s.run([msg('N1', now, 'a')]);
  assert.equal(s.asked(), 0);
  assert.deepEqual(await s.rows(), ['N1']);
});
