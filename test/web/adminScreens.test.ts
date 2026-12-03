// What every screen of this stage keeps: menu, access, 404 and no cache (NAR-01).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { users } from '../../src/db/schema.js';
import { createSession } from '../../src/services/auth.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { open, startAdmin, until, type Admin } from './adminHarness.js';

let admin: Admin;
let base: string;
/** The seven screens, with the item each one marks. */
let screens: [path: string, marked: string][];
before(async () => {
  admin = await startAdmin();
  base = `/admin/c/${admin.client.id}`;
  // Only a store with the alert on counts its leads without an answer.
  await alertStore(admin.db, admin.client);
  const lead = await addLead(admin.db, admin.client, [['c', Date.now() - 90 * MIN]], { name: 'Pessoa Secreta' });
  screens = [
    ['/exportacoes', 'Exportações'],
    ['/sistema', 'Sistema'],
    ['/atendimento', 'Atendimento'],
    ['/conversas', 'Conversas'],
    [`/conversas/${lead.conversationId}`, 'Conversas'],
    ['/leituras', 'Leituras'],
    ['/leituras/opcoes', 'Conversas'],
  ];
});
after(async () => {
  await admin.stop();
});

test('NAR-01 AC18: as sete telas trazem o mesmo menu, com os itens, a ordem, os destinos, o item marcado e a contagem', async () => {
  const items = [
    ['/admin?todos=1', 'Clientes'],
    ['/admin/sem-resposta', 'Sem resposta'],
    ...[['', 'Relatório'], ['/atendimento', 'Atendimento'], ['/conversas', 'Conversas'], ['/leituras', 'Leituras'], ['/contatos', 'Contatos'], ['/vendas', 'Vendas'], ['/exportacoes', 'Exportações'], ['/sistema', 'Sistema']].map(([path, label]) => [`${base}${path}`, label]),
  ];
  const { page } = await admin.window();
  for (const [path, marked] of screens) {
    await open(admin, page, `${base}${path}`);
    const menu = await page.locator('nav.side-nav a').evaluateAll((links) => links.map((a) => [a.getAttribute('href'), a.firstChild!.textContent!.trim()]));
    assert.deepEqual(menu, items, path);
    assert.deepEqual(await page.locator('nav a[aria-current="page"]').allTextContents(), [marked], path);
    await until(() => page.locator('#alert-count').textContent(), '1');
  }
});

test('NAR-01 AC20: sem sessão de administrador, as sete telas, o CSV e o áudio recusam com o destino de hoje, sem dado de loja', async () => {
  const [lojista] = await admin.db.select().from(users).where(eq(users.username, 'loja'));
  const paths = [...screens.map(([path]) => path), '/exportacoes/x.csv', '/conversas/1/audio/1'];
  for (const [cookie, to] of [['', '/login'], [`sid=${await createSession(admin.db, lojista!.id)}`, '/painel']] as const) {
    for (const path of paths) {
      const res = await fetch(`${admin.proxy.url}${base}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
      assert.deepEqual([res.status, new URL(res.headers.get('location')!, admin.proxy.url).pathname], [303, to], path);
      assert.doesNotMatch(await res.text(), /Pessoa Secreta|Loja Teste|side-nav/, path);
    }
  }
});

test('NAR-01 AC21: as sete telas de uma loja que não existe respondem 404, e todas as telas que existem saem sem cache', async () => {
  const cookie = `sid=${await createSession(admin.db, admin.adminId)}`;
  for (const [path] of screens) {
    const missing = await fetch(`${admin.proxy.url}/admin/c/9999${path}`, { redirect: 'manual', headers: { cookie } });
    assert.equal(missing.status, 404, path);
    assert.doesNotMatch(await missing.text(), /Pessoa Secreta/, path);
    const there = await fetch(`${admin.proxy.url}${base}${path}`, { redirect: 'manual', headers: { cookie } });
    assert.equal(there.status, 200, path);
    assert.match(there.headers.get('cache-control') ?? '', /no-store/, path);
  }
});
