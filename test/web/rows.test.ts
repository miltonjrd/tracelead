// The Next components drawn to markup and compared with the Fastify views they replace.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { chromium } from 'playwright';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Client, Contact, FunnelStage, Sale } from '../../src/db/schema.js';
import type { PanelRow } from '../../src/services/panel.js';
import { toPanelDto, type PanelData } from '../../src/services/panelView.js';
import { contactCard, ledgerRow, panelPage } from '../../src/views/panel.js';
import { FilterBar } from '../../web/app/painel/filter-bar.js';
import { ContactRow, LedgerRow } from '../../web/app/painel/rows.js';
import { outline } from './outline.js';

const now = Date.UTC(2026, 11, 2, 1, 30);
const client = { id: 1, timezone: 'America/Sao_Paulo', currency: 'BRL' } as Client;
const stages = [{ id: 3, clientId: 1, name: 'Orçamento', position: 0, createdAt: 0 }] as FunnelStage[];
const contact = (over: Partial<Contact> = {}) =>
  ({ id: 7, clientId: 1, name: 'Maria Souza', phone: '+5511900000001', firstMessageAt: now - 3_600_000, lastMessageAt: now - 3_000_000, statusAt: now - 3_600_000, status: 'aberto', origem: 'site', clickId: null, stageId: 3, ...over }) as Contact;

function dtoOf(row: PanelRow, st: FunnelStage[]) {
  const open = row.contact.status === 'aberto';
  const data: PanelData = { pendentes: open ? [row] : [], resolvidos: open ? [] : [row], total: open ? 1 : 0, page: 1, pages: 1, size: 15, q: '', origem: '', etapa: '', stages: st, de: '', ate: '' };
  const dto = toPanelDto(data, client, now);
  return { row: (open ? dto.pendentes : dto.marcados)[0]!, etapas: dto.etapas };
}

test('NPC-01 AC1: a linha de contato em aberto tem as classes, a estrutura e os textos de contactCard, sem style', () => {
  const sixDays = 6 * 86_400_000;
  const cases: [PanelRow, FunnelStage[]][] = [
    [{ contact: contact(), lastSale: null }, stages],
    [{ contact: contact({ name: null, stageId: null, clickId: 4, origem: 'anuncio' }), lastSale: null }, []],
    [{ contact: contact({ firstMessageAt: now - sixDays, lastMessageAt: now - sixDays, statusAt: now - sixDays }), lastSale: null }, stages],
  ];
  for (const [row, st] of cases) {
    const html = renderToStaticMarkup(createElement(ContactRow, dtoOf(row, st)));
    assert.deepEqual(outline(html), outline(contactCard(row, client, now, undefined, false, st).value));
    assert.doesNotMatch(html, /\sstyle=/);
  }
});

test('NPC-01 AC1: a linha de marcados tem as classes, a estrutura e os textos de ledgerRow, sem style', () => {
  const sale = { id: 1, contactId: 7, valorCentavos: 15000, soldAt: now } as Sale;
  const cases: [PanelRow, FunnelStage[]][] = [
    [{ contact: contact({ status: 'vendeu' }), lastSale: sale }, stages],
    [{ contact: contact({ status: 'nao_comprou', stageId: null }), lastSale: null }, stages],
  ];
  for (const [row, st] of cases) {
    const html = renderToStaticMarkup(createElement(LedgerRow, dtoOf(row, st)));
    assert.deepEqual(outline(html), outline(ledgerRow(row, client, undefined, false, st).value));
    assert.doesNotMatch(html, /\sstyle=/);
  }
  assert.match(renderToStaticMarkup(createElement(LedgerRow, dtoOf(cases[0]![0], stages))), /Vendeu R\$\s150,00/);
});

const listData = (over: Partial<PanelData> = {}): PanelData => ({ pendentes: [], resolvidos: [], total: 0, page: 1, pages: 1, size: 15, q: '', origem: '', etapa: '', stages, de: '', ate: '', ...over });
const bar = (data: PanelData) => renderToStaticMarkup(createElement(FilterBar, toPanelDto(data, client, now)));
const hrefs = (html: string) => [...html.matchAll(/<a class="period-link[^"]*" href="([^"]*)"/g)].map((m) => m[1]!.replaceAll('&amp;', '&'));

test('NPC-01 AC4: busca, origem, etapa, De, até e atalhos têm a estrutura de panelPage, e "Limpar" só aparece com filtro', () => {
  for (const data of [listData(), listData({ q: 'ana', origem: 'site', etapa: '3', de: '2026-11-01', ate: '2026-11-05', size: 30 }), listData({ stages: [], de: '2026-12-01', ate: '2026-12-01' })]) {
    const fastify = panelPage(data, client, now).value;
    const theirs = fastify.slice(fastify.indexOf('<form class="search"'), fastify.indexOf('</nav>', fastify.indexOf('period-shortcuts')) + 6);
    assert.deepEqual(outline(bar(data)), outline(theirs));
    assert.equal(bar(data).includes('>Limpar</a>'), !!(data.q || data.origem || data.de));
    assert.doesNotMatch(bar(data), /\sstyle=/);
  }
});

test('NPC-01 AC4: os atalhos põem o período no endereço e mantêm os outros filtros', () => {
  assert.deepEqual(hrefs(bar(listData())), ['/painel?q=', '/painel?de=2026-11-30&ate=2026-11-30', '/painel?de=2026-11-25&ate=2026-12-01', '/painel?de=2026-11-02&ate=2026-12-01']);
  assert.deepEqual(hrefs(bar(listData({ q: 'ana', size: 30, de: '2026-11-30', ate: '2026-11-30' }))).slice(0, 2), ['/painel?q=ana&por=30', '/painel?q=ana&de=2026-11-30&ate=2026-11-30&por=30']);
});

test('NPC-01 AC4: sem JavaScript o formulário envia por GET todos os campos, vazios incluídos', async () => {
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
    for (const [data, expected] of [
      [listData(), '?q=ana&origem=maps&etapa=&por=&de=&ate='],
      [listData({ stages: [], size: 50 }), '?q=ana&origem=maps&etapa=&por=50&de=&ate='],
    ] as const) {
      await page.route('http://loja.test/**', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8">${bar(data)}` }));
      await page.goto('http://loja.test/painel');
      await page.getByLabel('Pesquisar contatos').fill('ana');
      await page.getByLabel('Filtrar por origem').selectOption('maps');
      await page.getByRole('button', { name: 'Pesquisar' }).click();
      await page.waitForURL('**/painel?**');
      assert.equal(new URL(page.url()).search, expected);
    }
  } finally {
    await browser.close();
  }
});
