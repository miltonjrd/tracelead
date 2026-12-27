// Nothing of these screens leaves the window or sits on top of something else (NAR-01, AD-004).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import type { Page } from 'playwright';
import { clients, contacts, conversationMessages, sales } from '../../src/db/schema.js';
import { runJob } from '../../src/jobs/runs.js';
import { addLead, MIN } from '../alertSeed.js';
import { open, startAdmin, type Admin } from './adminHarness.js';

let admin: Admin;
let base: string;
let talk: string;
before(async () => {
  admin = await startAdmin();
  base = `/admin/c/${admin.client.id}`;
  await admin.db.update(clients).set({ conversationMode: 'content', whatsappMode: 'baileys' }).where(eq(clients.id, admin.client.id));
  const lead = await addLead(admin.db, admin.client, [['c', Date.now() - 90 * MIN]], { name: 'Maria Aparecida de Souza Albuquerque' });
  await admin.db.update(contacts).set({ campanha: 'Pesquisa - Orçamento - Zona Sul - Setembro' }).where(eq(contacts.id, lead.contactId));
  const [first] = await admin.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, lead.conversationId));
  await admin.db.update(conversationMessages).set({ content: 'guardado' }).where(eq(conversationMessages.id, first!.id));
  admin.content.putText(admin.client.id, first!.id, `Olá, vi o anúncio. Quanto custa o orçamento? ${'https://exemplo.com/um-endereco-muito-comprido-'.repeat(3)}`);
  const [voice] = await admin.db
    .insert(conversationMessages)
    .values({ conversationId: lead.conversationId, clientId: admin.client.id, waId: 'voz', sender: 'loja', sentAt: Date.now() - 80 * MIN, kind: 'audio', content: 'guardado', audioSeconds: 8 })
    .returning();
  admin.content.putAudio(admin.client.id, voice!.id, Buffer.from('som'));
  talk = `${base}/conversas/${lead.conversationId}`;
  // The sale is of another contact: the note of `talk` keeps "Motivo de perda", its widest field.
  const buyer = await addLead(admin.db, admin.client, [['c', Date.now() - 200 * MIN]], { name: 'Comprou' });
  await admin.db.insert(sales).values({ clientId: admin.client.id, contactId: buyer.contactId, valorCentavos: 125_090, soldAt: Date.now(), createdAt: Date.now(), updatedAt: Date.now() });
  await runJob(admin.db, 'backup', null, async () => `copiado para /var/backups/${'tracelead-'.repeat(8)}.db`);
});
after(async () => {
  await admin.stop();
});

/**
 * What of the screen leaves the window, comes closer than 12 px to its right edge, or covers another
 * field or button. A wide table is let be: it scrolls inside its frame.
 */
const problems = async (page: Page) => {
  // tsx names the inner functions with a helper the page does not have.
  await page.evaluate('window.__name = (f) => f');
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: string[] = [];
    if (document.documentElement.scrollWidth > width) found.push(`a página rola: ${document.documentElement.scrollWidth} > ${width}`);
    const name = (el: Element) => `${el.tagName.toLowerCase()}.${el.className} ${(el.getAttribute('name') ?? el.textContent ?? '').trim().slice(0, 30)}`;
    const shown = (selector: string) => [...document.querySelectorAll(selector)].filter((el) => !el.closest('.table-wrap table') && el.getBoundingClientRect().width > 0);
    for (const el of shown('main input, main select, main textarea, main audio, main button, main .btn, main .card, main .table-wrap, main .msg, main pre, main .empty')) {
      const { left, right } = el.getBoundingClientRect();
      if (left < 0 || right > width - 12 + 0.5) found.push(`fora da largura: ${name(el)} (${Math.round(left)} a ${Math.round(right)} de ${width})`);
    }
    const controls = shown('main input, main select, main textarea, main audio, main button, main a.btn');
    controls.forEach((a, i) => {
      const x = a.getBoundingClientRect();
      for (const b of controls.slice(i + 1)) {
        const y = b.getBoundingClientRect();
        if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 0.5 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 0.5) found.push(`sobrepostos: ${name(a)} e ${name(b)}`);
      }
    });
    return found;
  });
};

async function screen(path: string, width: number) {
  const { page } = await admin.window({ width, height: 844 });
  await open(admin, page, path);
  return page;
}

test('NAR-01 AC15: a 390 px, Sistema, Conversas, ficha, Novo cliente e Vendas ficam dentro da largura, sem sobreposição nem rolagem horizontal', async () => {
  const found: Record<string, string[]> = {};
  for (const path of [`${base}/sistema`, `${base}/conversas`, talk, '/admin/novo', `${base}/vendas`]) {
    const page = await screen(path, 390);
    await page.locator('main h1').waitFor();
    found[path] = await problems(page);
  }
  assert.deepEqual(Object.fromEntries(Object.entries(found).filter(([, list]) => list.length)), {});
});

test('NAR-01 AC16: a 390 px, uma tabela mais larga que a tela rola dentro do próprio quadro', async () => {
  // Conversas is not here: on a phone each of its lines is a block, as in the panel's contacts.
  for (const path of [`${base}/sistema`]) {
    const page = await screen(path, 390);
    const frames = await page.locator('main .table-wrap').evaluateAll((all) =>
      all.map((el) => {
        const wider = el.scrollWidth > el.clientWidth;
        el.scrollLeft = el.scrollWidth;
        return { wider, scrolled: el.scrollLeft > 0, right: el.getBoundingClientRect().right };
      }),
    );
    assert.ok(frames.some((f) => f.wider), `${path}: nenhuma tabela mais larga que a tela`);
    for (const f of frames) assert.deepEqual([f.scrolled, f.right <= 390], [f.wider, true], path);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, path);
  }
});

test('NAR-01 AC17: a 1280 px, a coluna lateral da ficha fica dentro da largura, com margem à direita e sem rolagem horizontal', async () => {
  const page = await screen(talk, 1280);
  assert.deepEqual(await problems(page), []);
  assert.equal(await page.getByLabel('Motivo de perda').count(), 1);
  // The side column keeps about the width of its capture; the messages are the ones that give way.
  const side = await page.locator('main aside').evaluate((el) => el.getBoundingClientRect().width);
  assert.ok(side >= 370 && side <= 376, `coluna lateral com ${side} px`);
  // The cards of the side column end inside the content, which keeps its own margin to the window.
  const main = await page.locator('main').evaluate((el) => el.getBoundingClientRect().right);
  const cards = await page.locator('main aside .card, main aside select, main aside textarea').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().right));
  assert.ok(cards.length > 3 && cards.every((right) => right <= main - 12), `${cards} passam de ${main - 12}`);
});

test('NAR-01 AD-005: a 1280 px, os campos de Sistema e Conversas ficam separados, dentro do cartão e com o texto de ajuda inteiro', async () => {
  for (const path of [`${base}/sistema`, `${base}/conversas`]) {
    const page = await screen(path, 1280);
    await page.locator('main h1').waitFor();
    assert.deepEqual(await problems(page), [], path);
    const outside = await page.locator('main .grid-form input, main .grid-form select').evaluateAll((all) =>
      all.filter((el) => el.getBoundingClientRect().right > el.closest('.card')!.getBoundingClientRect().right - 8).map((el) => el.getAttribute('name')),
    );
    assert.deepEqual(outside, [], path);
    // A placeholder has no size of its own to read: its text is measured in the font of its field.
    const cut = await page.locator('main .grid-form input[placeholder]').evaluateAll((all) =>
      all.flatMap((el) => {
        const style = getComputedStyle(el, '::placeholder');
        const pen = document.createElement('canvas').getContext('2d')!;
        pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const text = el.getAttribute('placeholder')!;
        const box = getComputedStyle(el);
        const room = el.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
        return text === 'usa o padrão do servidor' && pen.measureText(text).width > room ? [`${el.getAttribute('name')}: ${Math.round(pen.measureText(text).width)} em ${room}`] : [];
      }),
    );
    assert.deepEqual(cut, [], path);
    if (path.endsWith('sistema')) assert.equal(await page.locator('main input[placeholder="usa o padrão do servidor"]').count(), 3);
  }
});
