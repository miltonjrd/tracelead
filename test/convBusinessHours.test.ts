import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultHours, hoursFromColumn, isWithinHours, parseHours } from '../src/lib/businessHours.js';
import { fromLocal } from '../src/lib/time.js';

const SP = 'America/Sao_Paulo';
const at = (date: string, time: string, tz = SP) => fromLocal(date, tz, time);

test('horário comercial: padrão é segunda a sábado das 08:00 às 18:00 e domingo fechado', () => {
  const h = defaultHours();
  assert.equal(h[0], null);
  for (const d of [1, 2, 3, 4, 5, 6]) assert.deepEqual(h[d], { start: '08:00', end: '18:00' });
  assert.notEqual(defaultHours()[1], h[1], 'cada chamada devolve cópia');
});

test('horário comercial: recusa início igual ou depois do fim e formato fora de HH:MM', () => {
  const open = { start: '08:00', end: '18:00' };
  const week = (day: unknown) => [null, day, open, open, open, open, null];
  assert.ok(parseHours(week({ start: '18:00', end: '08:00' })) instanceof Error, 'início depois do fim');
  assert.ok(parseHours(week({ start: '08:00', end: '08:00' })) instanceof Error, 'início igual ao fim');
  assert.ok(parseHours(week({ start: '8:00', end: '18:00' })) instanceof Error, 'sem zero à esquerda');
  assert.ok(parseHours(week({ start: '08:00', end: '24:00' })) instanceof Error, 'hora 24');
  assert.ok(parseHours(week({ start: '08:60', end: '18:00' })) instanceof Error, 'minuto 60');
  assert.ok(parseHours(week({ start: 800, end: 1800 })) instanceof Error, 'números');
  assert.ok(parseHours([null, null]) instanceof Error, 'faltam dias');
  assert.ok(parseHours('não é json') instanceof Error);
  assert.deepEqual(parseHours(week(open)), week(open));
  assert.deepEqual(parseHours(JSON.stringify(week(open))), week(open), 'texto JSON também vale');
});

test('horário comercial: limites, dia fechado e dia da semana', () => {
  const h = defaultHours();
  // 2026-11-23 é segunda, 2026-11-22 é domingo.
  assert.equal(isWithinHours(at('2026-11-23', '08:00'), SP, h), true, '08:00 está dentro');
  assert.equal(isWithinHours(at('2026-11-23', '07:59'), SP, h), false);
  assert.equal(isWithinHours(at('2026-11-23', '17:59'), SP, h), true);
  assert.equal(isWithinHours(at('2026-11-23', '18:00'), SP, h), false, '18:00 está fora');
  assert.equal(isWithinHours(at('2026-11-22', '10:00'), SP, h), false, 'domingo fechado');
  assert.equal(isWithinHours(at('2026-11-28', '10:00'), SP, h), true, 'sábado aberto');
});

test('horário comercial: usa o fuso da loja', () => {
  const h = defaultHours();
  const ts = Date.UTC(2026, 10, 23, 11, 0); // 08:00 em São Paulo, 07:00 em Manaus
  assert.equal(isWithinHours(ts, 'America/Sao_Paulo', h), true);
  assert.equal(isWithinHours(ts, 'America/Manaus', h), false);
  // 01:30 UTC de terça ainda é segunda à noite em São Paulo: fora; e o dia vem do fuso, não do UTC.
  const lateMonday = Date.UTC(2026, 10, 24, 1, 30);
  const sundayOnly = [{ start: '00:00', end: '23:59' }, null, null, null, null, null, null];
  assert.equal(isWithinHours(lateMonday, SP, sundayOnly), false);
  const mondayOnly = [null, { start: '00:00', end: '23:59' }, null, null, null, null, null];
  assert.equal(isWithinHours(lateMonday, SP, mondayOnly), true);
});

test('horário comercial: coluna nula ou ilegível vira o padrão', () => {
  assert.deepEqual(hoursFromColumn(null), defaultHours());
  assert.deepEqual(hoursFromColumn('lixo'), defaultHours());
  const custom = [null, { start: '09:00', end: '12:00' }, null, null, null, null, null];
  assert.deepEqual(hoursFromColumn(JSON.stringify(custom)), custom);
});
