// The funnel screen and its api, against the production build.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { contacts, funnelStages } from '../../src/db/schema.js';
import { createClient, createUser } from '../../src/services/accounts.js';
import { createSession } from '../../src/services/auth.js';
import { createStage, listStages, listStagesWithCounts, TEMPLATE_STAGES } from '../../src/services/funnel.js';
import { addContact } from '../resultsSeed.js';
import { listen, seed, startNext, startProxy } from './harness.js';

let ctx: Awaited<ReturnType<typeof seed>>;
let next: Awaited<ReturnType<typeof startNext>>;
let proxy: Awaited<ReturnType<typeof startProxy>>;
before(async () => {
  ctx = await seed();
  next = await startNext({ DATABASE_PATH: ctx.path, BASE_URL: 'http://localhost' });
  proxy = await startProxy({ next: next.url, fastify: await listen(ctx.app) });
});
after(async () => {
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
