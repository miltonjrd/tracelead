import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeFilters, encodeFilters, filtersCookieName } from '../web/lib/filters.js';

test('NPC-03 AC1: encodeFilters guarda busca, origem, etapa, De, até e "Por página", e nunca a página', () => {
  const value = encodeFilters({ q: 'maria souza', origem: 'indicacao', etapa: '7', de: '2026-11-01', ate: '2026-11-30', por: '50', pagina: '3', page: 3 });
  assert.deepEqual(decodeFilters(value), { q: 'maria souza', origem: 'indicacao', etapa: '7', de: '2026-11-01', ate: '2026-11-30', por: '50' });
  assert.doesNotMatch(value, /pagina|page/);
  assert.deepEqual(decodeFilters(encodeFilters({ etapa: 'sem' })), { etapa: 'sem' });
});

test('NPC-03 AC1: filtros vazios ou inválidos não deixam nada no cookie', () => {
  assert.equal(encodeFilters({}), '');
  assert.equal(encodeFilters({ q: '', origem: '', etapa: '', de: '', ate: '', por: '' }), '');
  assert.equal(encodeFilters({ pagina: '4' }), '');
  assert.equal(encodeFilters({ origem: 'inexistente', de: '31/12/2026', etapa: 'abc', por: '13' }), '');
  assert.deepEqual(decodeFilters(undefined), {});
  assert.deepEqual(decodeFilters(''), {});
});

test('NPC-03 AC1: a busca com acentos, espaço e símbolos volta igual', () => {
  const q = 'João & Maria; 50% = ok';
  assert.deepEqual(decodeFilters(encodeFilters({ q })), { q });
});

test('NPC-03 AC5: o nome do cookie leva o id da loja, para duas lojas no mesmo navegador não se misturarem', () => {
  assert.equal(filtersCookieName(7), 'tl-filtros-7');
  assert.notEqual(filtersCookieName(7), filtersCookieName(8));
});

test('NPC-03 AC6: decodeFilters ignora só o valor inválido e mantém o resto', () => {
  const value = 'q=ana&origem=inexistente&etapa=abc&de=30%2F11%2F2026&ate=2026-11-30&por=13&pagina=9';
  assert.deepEqual(decodeFilters(value), { q: 'ana', ate: '2026-11-30' });
  assert.deepEqual(decodeFilters('origem=indicacao&etapa=lixo&por=100'), { origem: 'indicacao', por: '100' });
  assert.deepEqual(decodeFilters('%%%&=&&q'), {});
});

test('NPC-03 AC6: com as etapas da loja, a etapa excluída é ignorada e os outros filtros valem', () => {
  const value = encodeFilters({ q: 'ana', etapa: '9', origem: 'indicacao' });
  assert.deepEqual(decodeFilters(value, [1, 2]), { q: 'ana', origem: 'indicacao' });
  assert.deepEqual(decodeFilters(value, [1, 9]), { q: 'ana', origem: 'indicacao', etapa: '9' });
  assert.deepEqual(decodeFilters('etapa=sem&q=ana', []), { q: 'ana', etapa: 'sem' });
});
