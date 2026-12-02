// The Next components drawn to markup and compared with the Fastify views they replace.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Client, Contact, FunnelStage, Sale } from '../../src/db/schema.js';
import type { PanelRow } from '../../src/services/panel.js';
import { toPanelDto, type PanelData } from '../../src/services/panelView.js';
import { contactCard, ledgerRow } from '../../src/views/panel.js';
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
