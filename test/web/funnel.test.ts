// The funnel screen and its api, against the production build.
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { eq } from 'drizzle-orm';
import { contacts, funnelStages, sessions as sessionRows, users } from '../../src/db/schema.js';
import { createClient, createUser } from '../../src/services/accounts.js';
import { createSession } from '../../src/services/auth.js';
import { createStage, listStages, listStagesWithCounts, TEMPLATE_STAGES } from '../../src/services/funnel.js';
import { addLead, alertStore, MIN } from '../alertSeed.js';
import { addContact } from '../resultsSeed.js';
import { listen, seed, startNext, startProxy } from './harness.js';
import { chosen } from './select.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
let browser: Browser;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
  await proxy.stop();
  await next.stop();
  await ctx.app.close();
  ctx.db.$client.close();
});

/** A store of its own with the stages asked for, so each case sees only what it adds. */
let stores = 0;
async function shop(names: string[] = []) {
  const client = await createClient(ctx.db, { name: `Loja do Funil ${++stores}` });
  const user = await createUser(ctx.db, { username: `f${stores}`, password: 'senha-123456', role: 'client', clientId: client.id });
  await ctx.db.delete(funnelStages).where(eq(funnelStages.clientId, client.id));
  for (const name of names) await createStage(ctx.db, client.id, name);
  const sid = await createSession(ctx.db, user.id);
  const cookie = `sid=${sid}`;
  const stages = () => listStages(ctx.db, client.id);
  const names_ = async () => (await stages()).map((s) => s.name);
  const id = async (name: string) => (await stages()).find((s) => s.name === name)!.id;
  const contactsIn = async (name: string, n: number) => {
    const stageId = await id(name);
    for (let i = 0; i < n; i++) await addContact(ctx.db, client, '2026-11-20', { stageId });
  };
  return { client, user, sid, cookie, names: names_, id, contactsIn };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const origin = () => new URL(next.url).origin;
const read = (cookie: string, path = '') => fetch(`${next.url}/painel/api/funil${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const write = (cookie: string, path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
  fetch(`${next.url}/painel/api/funil${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie, origin: origin(), 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
type Reply = { etapas: { id: number; nome: string; contatos: number }[]; mensagem?: string; erro?: string };
const reply = async (res: Response) => (await res.json()) as Reply;
const dto = async (s: Shop) => (await listStagesWithCounts(ctx.db, s.client.id)).map((e) => ({ id: e.id, nome: e.name, contatos: e.contacts }));

test('NPS-03 AC20: a leitura e cada ação da API devolvem as etapas e as contagens como estão no banco', async () => {
  const s = await shop(['Novo', 'Orçamento']);
  await s.contactsIn('Novo', 2);
  const first = await read(s.cookie);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await first.json(), { etapas: await dto(s) });

  const created = await write(s.cookie, '', { nome: '  Visita   agendada ' });
  assert.equal(created.status, 200);
  assert.equal(created.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await reply(created), { etapas: await dto(s), mensagem: 'Etapa “Visita agendada” criada.' });
  assert.deepEqual(await s.names(), ['Novo', 'Orçamento', 'Visita agendada']);

  const renamed = await reply(await write(s.cookie, `/${await s.id('Orçamento')}/renomear`, { nome: 'Proposta' }));
  assert.deepEqual(renamed, { etapas: await dto(s), mensagem: 'Etapa renomeada.' });
  assert.deepEqual(await s.names(), ['Novo', 'Proposta', 'Visita agendada']);

  assert.deepEqual(await reply(await write(s.cookie, `/${await s.id('Visita agendada')}/subir`)), { etapas: await dto(s) });
  assert.deepEqual(await s.names(), ['Novo', 'Visita agendada', 'Proposta']);
  assert.deepEqual(await reply(await write(s.cookie, `/${await s.id('Novo')}/descer`)), { etapas: await dto(s) });
  assert.deepEqual(await s.names(), ['Visita agendada', 'Novo', 'Proposta']);

  await s.contactsIn('Proposta', 1);
  assert.equal((await reply(await write(s.cookie, `/${await s.id('Proposta')}/excluir`))).mensagem, 'Etapa excluída. 1 contato ficou sem etapa.');
  assert.equal((await reply(await write(s.cookie, `/${await s.id('Novo')}/excluir`))).mensagem, 'Etapa excluída. 2 contatos ficaram sem etapa.');
  const last = await reply(await write(s.cookie, `/${await s.id('Visita agendada')}/excluir`));
  assert.deepEqual(last, { etapas: [], mensagem: 'Etapa excluída.' });

  const template = await reply(await write(s.cookie, '/modelo'));
  assert.equal(template.mensagem, 'Modelo criado. Renomeie, reordene ou exclua as etapas como quiser.');
  assert.deepEqual(template.etapas.map((e) => e.nome), [...TEMPLATE_STAGES]);
});

test('NPS-03 AC14: nome vazio, longo ou repetido responde 422 com a mensagem do serviço e a lista, sem gravar', async () => {
  const s = await shop(['Novo', 'Orçamento']);
  const before = await dto(s);
  for (const [path, nome, erro] of [
    ['', '   ', 'Digite o nome da etapa.'],
    ['', 'x'.repeat(41), 'O nome da etapa pode ter até 40 letras.'],
    ['', 'novo', 'Já existe uma etapa chamada "Novo".'],
    [`/${await s.id('Orçamento')}/renomear`, '', 'Digite o nome da etapa.'],
    [`/${await s.id('Orçamento')}/renomear`, 'x'.repeat(41), 'O nome da etapa pode ter até 40 letras.'],
    [`/${await s.id('Orçamento')}/renomear`, 'NOVO', 'Já existe uma etapa chamada "Novo".'],
  ] as const) {
    const res = await write(s.cookie, path, { nome });
    assert.equal(res.status, 422, `${path} ${nome}`);
    assert.deepEqual(await res.json(), { erro, etapas: before });
  }
  assert.deepEqual(await dto(s), before);
});

test('NPS-03 AC18: etapa de outra loja ou que não existe mais é recusada com "Etapa não encontrada.", sem alterar dados', async () => {
  const mine = await shop(['Minha']);
  const theirs = await shop(['Primeira', 'Deles']);
  await theirs.contactsIn('Deles', 1);
  const foreign = await theirs.id('Deles');
  const snapshot = async () => [await dto(mine), await dto(theirs), await ctx.db.select().from(contacts).where(eq(contacts.clientId, theirs.client.id))];
  const before = await snapshot();
  for (const id of [foreign, 999_999]) {
    for (const verb of ['renomear', 'subir', 'descer', 'excluir']) {
      const res = await write(mine.cookie, `/${id}/${verb}`, { nome: 'Outro' });
      assert.equal(res.status, 422, `${id} ${verb}`);
      assert.deepEqual(await res.json(), { erro: 'Etapa não encontrada.', etapas: before[0] });
    }
  }
  assert.deepEqual(await snapshot(), before);
  for (const path of ['/abc/excluir', `/${foreign}/apagar`, '/modelo/excluir', `/${foreign}`, `/${foreign}/subir/mais`]) {
    assert.equal((await write(mine.cookie, path)).status, 404, path);
  }
  assert.equal((await read(mine.cookie, '/modelo')).status, 404);
  assert.deepEqual(await snapshot(), before);
});

test('NPS-06 AC2: sem sessão válida de loja a API do Funil responde 401 em JSON com no-store, sem gravar', async () => {
  const s = await shop(['Novo']);
  const admin = ctx.db.$client.prepare("select id from users where username = 'admin'").get() as { id: number };
  const stageId = await s.id('Novo');
  for (const cookie of ['', 'sid=desconhecido', `sid=${await createSession(ctx.db, admin.id)}`]) {
    for (const res of [await read(cookie), await write(cookie, '', { nome: 'De fora' }), await write(cookie, `/${stageId}/excluir`)]) {
      assert.equal(res.status, 401);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(res.headers.get('location'), null);
      assert.deepEqual(Object.keys((await res.json()) as object), ['erro']);
    }
  }
  assert.deepEqual(await s.names(), ['Novo']);
});

test('NPS-06 AC3: gravação no Funil com Origin de outro host, sem Origin ou sem corpo JSON é recusada com 403, sem gravar', async () => {
  const s = await shop(['Novo', 'Orçamento']);
  const stageId = await s.id('Orçamento');
  const url = (path: string) => `${next.url}/painel/api/funil${path}`;
  for (const path of ['', '/modelo', `/${stageId}/renomear`, `/${stageId}/subir`, `/${stageId}/excluir`]) {
    const attempts = [
      await write(s.cookie, path, { nome: 'De fora' }, { origin: 'https://site-malicioso.com' }),
      await fetch(url(path), { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json' }, body: '{"nome":"De fora"}' }),
      await write(s.cookie, path, 'nome=De+fora', { 'content-type': 'application/x-www-form-urlencoded' }),
      await write(s.cookie, path, 'isto não é json'),
    ];
    for (const res of attempts) {
      assert.equal(res.status, 403, path);
      assert.deepEqual(await res.json(), { erro: 'Pedido recusado.' });
    }
  }
  assert.deepEqual(await s.names(), ['Novo', 'Orçamento']);
});

test('NPS-06 AC4: a API do Funil identifica a loja só pela sessão', async () => {
  const mine = await shop(['Minha']);
  const other = await shop(['Da outra']);
  const forged = `?clientId=${other.client.id}&client_id=${other.client.id}&loja=${other.client.id}`;
  assert.deepEqual((await reply(await read(mine.cookie, forged))).etapas.map((e) => e.nome), ['Minha']);
  await write(mine.cookie, forged, { nome: 'Nova', clientId: other.client.id, client_id: other.client.id }, { 'x-client-id': String(other.client.id) });
  assert.deepEqual(await mine.names(), ['Minha', 'Nova']);
  assert.deepEqual(await other.names(), ['Da outra']);
});

test('NPS-03 AC17: a falha inesperada numa gravação responde 500, e o log traz só loja e etapa', async () => {
  const s = await shop(['Novo']);
  ctx.db.$client.exec("create trigger falha_funil before update on funnel_stages begin select raise(abort, 'SEGREDO-DO-BANCO'); end");
  try {
    const stageId = await s.id('Novo');
    const res = await write(s.cookie, `/${stageId}/renomear`, { nome: 'NOME-DIGITADO' });
    assert.equal(res.status, 500);
    assert.doesNotMatch(await res.text(), /SEGREDO|NOME-DIGITADO/);
    assert.match(next.logs(), new RegExp(`Falha na ação do funil: loja ${s.client.id}, etapa ${stageId}`));
    assert.doesNotMatch(next.logs(), /SEGREDO|NOME-DIGITADO/);
  } finally {
    ctx.db.$client.exec('drop trigger falha_funil');
  }
});

// ---- the screen ----

/** The HTML a person sees, without the scripts. */
async function screen(s: Shop) {
  const res = await fetch(`${next.url}/painel/funil`, { redirect: 'manual', headers: { cookie: s.cookie } });
  assert.equal(res.status, 200);
  return (await res.text()).replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '');
}
const INTRO =
  'Crie as etapas do seu atendimento, na ordem em que o contato avança. Depois, escolha a etapa de cada contato na lista de Contatos. O funil é só para você se organizar e não muda o que é enviado ao Google Ads.';
/** The opening tag of the control with this attribute. */
const tag = (html: string, mark: string) => html.match(new RegExp(`<(?:input|button)\\b[^>]*${mark}[^>]*>`))![0];
const disabled = (t: string) => /\sdisabled=""/.test(t);

test('NPS-03 AC1: o HTML já traz o título, o texto, o campo novo e as etapas na ordem, com contagens e setas', async () => {
  const s = await shop(['Em conversa', 'Orçamento', 'Negociando']);
  await s.contactsIn('Em conversa', 2);
  await s.contactsIn('Orçamento', 1);
  const html = await screen(s);
  assert.match(html, /<title>Funil · TraceLead<\/title>/);
  assert.match(html, /<main class="panel-col"/);
  assert.match(html, /<h1>Funil<\/h1>/);
  assert.ok(html.includes(`<p class="muted">${INTRO}</p>`));
  assert.match(html, /<label for="nova-etapa">Nova etapa<\/label>/);
  assert.match(tag(html, 'id="nova-etapa"'), /placeholder="Ex.: Visita agendada"/);
  assert.match(html, /<h2 class="section-title">Etapas <span class="count">3<\/span><\/h2>/);
  const rows = html.split('<li class="stage-row"').slice(1);
  assert.deepEqual(rows.map((r) => tag(r, 'name="nome"').match(/value="([^"]*)"/)![1]), ['Em conversa', 'Orçamento', 'Negociando']);
  assert.deepEqual(rows.map((r) => r.match(/class="stage-count muted"[^>]*>([^<]*)</)![1]), ['2 contatos', '1 contato', '0 contatos']);
  assert.deepEqual(rows.map((r) => [disabled(tag(r, 'title="Mover para cima"')), disabled(tag(r, 'title="Mover para baixo"'))]), [[true, false], [false, false], [false, true]]);
  for (const r of rows) assert.match(r, />Salvar<\/button>[\s\S]*>Excluir<\/button>/);
  assert.doesNotMatch(html, /Usar modelo sugerido|class="flash/);
});

test('NPS-03 AC3: sem etapas a tela traz o texto do modelo e o botão "Usar modelo sugerido"', async () => {
  const html = await screen(await shop());
  assert.ok(html.includes('<p class="empty">Nenhuma etapa ainda. Adicione a primeira acima ou comece com um modelo (Novo, Em conversa, Orçamento, Negociando) e ajuste do seu jeito.</p>'));
  assert.match(html, /<button class="btn btn-secondary" type="submit">Usar modelo sugerido<\/button>/);
  assert.doesNotMatch(html, /stage-list|section-title/);
  assert.equal(disabled(tag(html, 'id="nova-etapa"')), false);
});

test('NPS-03 AC12: o número de contatos de uma etapa leva a Contatos filtrado por ela', async () => {
  const s = await shop(['Novo']);
  await s.contactsIn('Novo', 3);
  assert.ok((await screen(s)).includes(`<a class="stage-count muted" href="/painel?etapa=${await s.id('Novo')}">3 contatos</a>`));
});

test('NPS-03 AC13: com 20 etapas o campo "Nova etapa" e "Adicionar" ficam desabilitados', async () => {
  const names = Array.from({ length: 19 }, (_, i) => `Etapa ${i}`);
  const s = await shop(names);
  const add = (html: string) => html.slice(html.indexOf('class="stage-add"'), html.indexOf('</form>', html.indexOf('class="stage-add"')));
  let form = add(await screen(s));
  assert.deepEqual([disabled(tag(form, 'id="nova-etapa"')), disabled(tag(form, 'type="submit"'))], [false, false]);
  await createStage(ctx.db, s.client.id, 'Vigésima');
  form = add(await screen(s));
  assert.deepEqual([disabled(tag(form, 'id="nova-etapa"')), disabled(tag(form, 'type="submit"'))], [true, true]);
});

// ---- the actions, in the browser ----

let bctx: BrowserContext;
let page: Page;
let problems: string[];
/** The questions the browser asked, and what the next one gets. */
let questions: string[];
let accept: boolean;
beforeEach(async () => {
  bctx = await browser.newContext();
  await bctx.addInitScript(`document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI))`);
  page = await bctx.newPage();
  page.setDefaultTimeout(10_000);
  problems = [];
  questions = [];
  accept = true;
  page.on('pageerror', (e) => void problems.push(e.message));
  page.on('console', (m) => void (m.type() === 'error' && /CSP|hydrat/i.test(m.text()) && problems.push(m.text())));
  page.on('dialog', (d) => {
    questions.push(d.message());
    void (accept ? d.accept() : d.dismiss());
  });
});
afterEach(async () => {
  await bctx.close();
});

async function open(s: Shop) {
  await bctx.addCookies([{ name: 'sid', value: s.sid, url: proxy.url }]);
  await page.goto(`${proxy.url}/painel/funil`, { waitUntil: 'networkidle' });
  await page.evaluate('window.sameDocument = true');
}
const notReloaded = async () => assert.equal(await page.evaluate('window.sameDocument === true'), true, 'a página não recarregou');
const text = (value: string) => page.getByText(value, { exact: true }).waitFor();
const field = () => page.getByLabel('Nova etapa');
const button = (name: string) => page.getByRole('button', { name, exact: true });
const row = (position: number) => page.locator('.stage-row').nth(position);
const nameIn = (position: number) => row(position).locator('input[name="nome"]');
const onScreen = () => page.locator('.stage-row input[name="nome"]').evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
const counts = () => page.locator('.stage-count').allTextContents();
const flashes = () => page.locator('.flash:not(.sound-blocked):visible').allTextContents();
/** Waits until the list on the screen reads like this. */
async function listIs(names: string[]) {
  for (let i = 0; i < 50 && JSON.stringify(await onScreen()) !== JSON.stringify(names); i++) await page.waitForTimeout(100);
  assert.deepEqual(await onScreen(), names);
}

test('NPS-03 AC5: "Adicionar" cria a etapa no fim, esvazia o campo e mostra a mensagem sem recarregar', async () => {
  const s = await shop(['Novo']);
  await open(s);
  await field().fill('Visita agendada');
  await button('Adicionar').click();
  await text('Etapa “Visita agendada” criada.');
  await listIs(['Novo', 'Visita agendada']);
  assert.equal(await field().inputValue(), '');
  assert.equal(await page.locator('.section-title .count').textContent(), '2');
  assert.deepEqual(await s.names(), ['Novo', 'Visita agendada']);
  await notReloaded();
  assert.deepEqual(problems, []);
});

test('NPS-03 AC6: "Salvar" renomeia a etapa e mostra "Etapa renomeada." sem recarregar', async () => {
  const s = await shop(['Novo', 'Orçamento']);
  await open(s);
  await nameIn(1).fill('  Proposta   enviada ');
  await row(1).getByRole('button', { name: 'Salvar' }).click();
  await text('Etapa renomeada.');
  await listIs(['Novo', 'Proposta enviada']);
  assert.deepEqual(await s.names(), ['Novo', 'Proposta enviada']);
  await notReloaded();
});

test('NPS-03 AC7: as setas trocam a etapa com a vizinha sem recarregar', async () => {
  const s = await shop(['A', 'B', 'C']);
  await open(s);
  await button('Mover C para cima').click();
  await listIs(['A', 'C', 'B']);
  await button('Mover A para baixo').click();
  await listIs(['C', 'A', 'B']);
  assert.deepEqual(await s.names(), ['C', 'A', 'B']);
  assert.deepEqual([await button('Mover C para cima').isDisabled(), await button('Mover B para baixo').isDisabled()], [true, true]);
  assert.deepEqual(await flashes(), []);
  await notReloaded();
});

test('NPS-03 AC8: "Excluir" pede a confirmação do navegador com o texto de hoje, com a contagem quando há contatos', async () => {
  const s = await shop(['Vazia', 'Cheia']);
  await s.contactsIn('Cheia', 3);
  await open(s);
  accept = false;
  await row(0).getByRole('button', { name: 'Excluir' }).click();
  await row(1).getByRole('button', { name: 'Excluir' }).click();
  assert.deepEqual(questions, ['Excluir a etapa “Vazia”?', 'Excluir a etapa “Cheia”? Os 3 contatos continuam no sistema, só ficam sem etapa.']);
});

test('NPS-03 AC9: a exclusão confirmada apaga a etapa e diz quantos contatos ficaram sem etapa', async () => {
  const s = await shop(['Vazia', 'Uma', 'Duas']);
  await s.contactsIn('Uma', 1);
  await s.contactsIn('Duas', 2);
  await open(s);
  await row(2).getByRole('button', { name: 'Excluir' }).click();
  await text('Etapa excluída. 2 contatos ficaram sem etapa.');
  await listIs(['Vazia', 'Uma']);
  await row(1).getByRole('button', { name: 'Excluir' }).click();
  await text('Etapa excluída. 1 contato ficou sem etapa.');
  await listIs(['Vazia']);
  await row(0).getByRole('button', { name: 'Excluir' }).click();
  await text('Etapa excluída.');
  await button('Usar modelo sugerido').waitFor();
  assert.deepEqual(await s.names(), []);
  await notReloaded();
});

test('NPS-03 AC10: a confirmação cancelada não exclui nem pede nada ao servidor', async () => {
  const s = await shop(['Fica']);
  await open(s);
  let writes = 0;
  page.on('request', (r) => void (r.method() === 'POST' && r.url().includes('/painel/api/funil') && writes++));
  accept = false;
  await button('Excluir').click();
  await page.waitForTimeout(500);
  assert.equal(questions.length, 1);
  assert.equal(writes, 0);
  assert.deepEqual(await s.names(), ['Fica']);
  await listIs(['Fica']);
});

test('NPS-03 AC11: "Usar modelo sugerido" cria as etapas do modelo e mostra a mensagem', async () => {
  const s = await shop();
  await open(s);
  await button('Usar modelo sugerido').click();
  await text('Modelo criado. Renomeie, reordene ou exclua as etapas como quiser.');
  await listIs([...TEMPLATE_STAGES]);
  assert.deepEqual(await s.names(), [...TEMPLATE_STAGES]);
  await notReloaded();
  assert.deepEqual(problems, []);
});

test('NPS-03 AC12: tocar no número de contatos abre Contatos filtrado pela etapa', async () => {
  const s = await shop(['Novo', 'Outra']);
  await s.contactsIn('Novo', 2);
  await open(s);
  await page.getByRole('link', { name: '2 contatos' }).click();
  await page.waitForURL((url) => url.pathname === '/painel');
  assert.equal(new URL(page.url()).search, `?etapa=${await s.id('Novo')}`);
  assert.equal(await chosen(page.getByLabel('Filtrar por etapa')), String(await s.id('Novo')));
});

test('NPS-03 AC13: a vigésima etapa desabilita o campo e "Adicionar", e excluir uma os reabre', async () => {
  const s = await shop(Array.from({ length: 19 }, (_, i) => `Etapa ${i}`));
  await open(s);
  await field().fill('Vigésima');
  await button('Adicionar').click();
  await text('Etapa “Vigésima” criada.');
  assert.deepEqual([await field().isDisabled(), await button('Adicionar').isDisabled()], [true, true]);
  await row(19).getByRole('button', { name: 'Excluir' }).click();
  await text('Etapa excluída.');
  assert.deepEqual([await field().isDisabled(), await button('Adicionar').isDisabled()], [false, false]);
});

test('NPS-03 AC14: o nome recusado mostra a mensagem junto do formulário ou da etapa, mantém o texto e não grava', async () => {
  const s = await shop(['Novo', 'Orçamento']);
  await open(s);
  for (const [typed, erro] of [['novo', 'Já existe uma etapa chamada "Novo".'], ['   ', 'Digite o nome da etapa.']] as const) {
    await field().fill(typed);
    await button('Adicionar').click();
    await text(erro);
    assert.equal(await field().inputValue(), typed);
    assert.equal(await page.locator('.stage-add').evaluate((el) => el.previousElementSibling!.textContent), erro);
    assert.deepEqual(await flashes(), [erro]);
  }
  // The field stops at 40 letters; without that stop the service still refuses.
  await field().evaluate((el) => el.removeAttribute('maxlength'));
  await field().fill('x'.repeat(41));
  await button('Adicionar').click();
  await text('O nome da etapa pode ter até 40 letras.');
  assert.equal(await field().inputValue(), 'x'.repeat(41));
  for (const [typed, erro] of [['NOVO', 'Já existe uma etapa chamada "Novo".'], ['  ', 'Digite o nome da etapa.']] as const) {
    await nameIn(1).fill(typed);
    await row(1).getByRole('button', { name: 'Salvar' }).click();
    await row(1).locator('.stage-error', { hasText: erro }).waitFor();
    assert.equal(await nameIn(1).inputValue(), typed);
    assert.deepEqual(await flashes(), [erro]);
  }
  assert.deepEqual(await s.names(), ['Novo', 'Orçamento']);
  await notReloaded();
});

test('NPS-03 AC15: o texto digitado e não salvo nas outras etapas continua depois de cada ação', async () => {
  const s = await shop(['A', 'B', 'C']);
  await open(s);
  await nameIn(0).fill('rascunho de A');
  await field().fill('D');
  await button('Adicionar').click();
  await listIs(['rascunho de A', 'B', 'C', 'D']);
  await field().fill('ainda não criada');
  await nameIn(1).fill('Bê');
  await row(1).getByRole('button', { name: 'Salvar' }).click();
  await text('Etapa renomeada.');
  await listIs(['rascunho de A', 'Bê', 'C', 'D']);
  await button('Mover A para baixo').click();
  await listIs(['Bê', 'rascunho de A', 'C', 'D']);
  await row(3).getByRole('button', { name: 'Excluir' }).click();
  await listIs(['Bê', 'rascunho de A', 'C']);
  assert.equal(await field().inputValue(), 'ainda não criada');
  assert.deepEqual(await s.names(), ['Bê', 'A', 'C']);
});

test('NPS-03 AC16: com uma ação em andamento os controles de ação do funil ficam desabilitados', async () => {
  const s = await shop(['A', 'B', 'C']);
  await open(s);
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  let writes = 0;
  await page.route('**/painel/api/funil/**', async (route) => {
    writes++;
    await held;
    await route.continue();
  });
  const enabled = () => page.locator('main button').evaluateAll((els) => els.filter((el) => !(el as HTMLButtonElement).disabled).length);
  assert.ok((await enabled()) > 0);
  await button('Mover B para cima').click();
  await page.waitForTimeout(200);
  assert.equal(await enabled(), 0);
  // Enter in a field asks for nothing either.
  await field().fill('Enquanto isso');
  await field().press('Enter');
  await nameIn(2).press('Enter');
  await page.waitForTimeout(200);
  assert.equal(writes, 1);
  release();
  await listIs(['B', 'A', 'C']);
  assert.equal(await button('Adicionar').isDisabled(), false);
  assert.equal(await field().inputValue(), 'Enquanto isso');
});

test('NPS-03 AC17: a ação que falha por rede ou erro do servidor mantém a lista e mostra o texto de rede', async () => {
  const s = await shop(['A', 'B']);
  await open(s);
  const NETWORK = 'Não deu para salvar. Confira a conexão e toque de novo.';
  let mode: 'abort' | '500' = 'abort';
  await page.route('**/painel/api/funil**', (route) => (mode === 'abort' ? route.abort() : route.fulfill({ status: 500, body: 'erro' })));
  for (mode of ['abort', '500']) {
    await field().fill('Nova');
    await button('Adicionar').click();
    await text(NETWORK);
    assert.deepEqual(await flashes(), [NETWORK]);
    assert.equal(await field().inputValue(), 'Nova');
    await button('Mover A para baixo').click();
    await row(0).locator('.stage-error', { hasText: NETWORK }).waitFor();
    assert.deepEqual(await flashes(), [NETWORK]);
    await row(1).getByRole('button', { name: 'Excluir' }).click();
    await row(1).locator('.stage-error', { hasText: NETWORK }).waitFor();
    await listIs(['A', 'B']);
    assert.equal(await button('Adicionar').isDisabled(), false);
  }
  assert.deepEqual(await s.names(), ['A', 'B']);
  await notReloaded();
});

test('NPS-03 AC18: a ação numa etapa que não existe mais mostra "Etapa não encontrada." e relê a lista', async () => {
  const s = await shop(['A', 'B']);
  await open(s);
  // Another tab deletes A and creates C.
  await ctx.db.delete(funnelStages).where(eq(funnelStages.id, await s.id('A')));
  await createStage(ctx.db, s.client.id, 'C');
  await nameIn(0).fill('Outro nome');
  await row(0).getByRole('button', { name: 'Salvar' }).click();
  await text('Etapa não encontrada.');
  await listIs(['B', 'C']);
  assert.deepEqual(await s.names(), ['B', 'C']);
  await notReloaded();
});

test('NPS-03 AC20: depois de uma ação a lista e as contagens são as do servidor', async () => {
  const s = await shop(['A']);
  await open(s);
  await s.contactsIn('A', 4);
  await createStage(ctx.db, s.client.id, 'De outra aba');
  assert.deepEqual(await counts(), ['0 contatos']);
  await field().fill('B');
  await button('Adicionar').click();
  await listIs(['A', 'De outra aba', 'B']);
  assert.deepEqual(await counts(), ['4 contatos', '0 contatos', '0 contatos']);
});

test('NPS EDGE2: com a sessão vencida, a próxima ação no Funil leva a /login', async () => {
  const s = await shop(['A']);
  await open(s);
  await ctx.db.delete(sessionRows).where(eq(sessionRows.userId, s.user.id));
  await field().fill('Depois');
  await button('Adicionar').click();
  await page.waitForURL('**/login');
  assert.deepEqual(await s.names(), ['A']);
});

// ---- the screen in the panel, behind the proxy ----

test('NPS-06 AC1: sem sessão de loja o Funil redireciona para o login ou para o admin, sem dados da loja', async () => {
  const s = await shop(['Etapa Secreta']);
  const get = (cookie: string) => fetch(`${proxy.url}/painel/funil`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const anonymous = await get('');
  assert.deepEqual([anonymous.status, anonymous.headers.get('location')], [303, '/login']);
  const admin = ctx.db.$client.prepare("select id from users where username = 'admin'").get() as { id: number };
  const res = await get(`sid=${await createSession(ctx.db, admin.id)}`);
  assert.deepEqual([res.status, res.headers.get('location')], [303, '/admin']);
  for (const body of [await anonymous.text(), await res.text()]) assert.doesNotMatch(body, /Etapa Secreta|Loja do Funil/);
  await ctx.db.update(users).set({ mustChangePassword: true }).where(eq(users.id, s.user.id));
  const pending = await get(s.cookie);
  assert.deepEqual([pending.status, pending.headers.get('location')], [303, '/senha']);
});

test('NPS-06 AC6: o menu da tela marca Funil e traz o contador da loja com alerta', async () => {
  const s = await shop(['Novo']);
  await alertStore(ctx.db, s.client);
  for (let i = 0; i < 2; i++) await addLead(ctx.db, s.client, [['c', Date.now() - 60 * MIN - i * MIN]]);
  const nav = (await screen(s)).match(/<nav class="side-nav"[^>]*>[\s\S]*?<\/nav>/)![0];
  assert.deepEqual([...nav.matchAll(/<a class="side-link( active)?"[^>]*>([A-Za-z]+)/g)].map((m) => [m[2], !!m[1]]), [
    ['Contatos', false], ['Resultados', false], ['Funil', true], ['WhatsApp', false],
  ]);
  assert.match(nav, /aria-current="page"[^>]*>Funil</);
  assert.match(nav, /data-alert-feed="\/painel\/sem-resposta"/);
  assert.match(nav, /<span id="alert-count" class="count alert-count">2<\/span>/);
});

test('NPS-03 AC1: com o app.css do Fastify na frente o Funil abre estilizado, sem violação de CSP', async () => {
  await open(await shop(['Novo']));
  assert.equal(await page.locator('.shell').evaluate((el) => getComputedStyle(el).display), 'grid');
  assert.equal(await page.locator('.stage-row').evaluate((el) => getComputedStyle(el).display), 'grid');
  assert.deepEqual(problems, []);
});
