import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, item, openPage } from './alertBrowser.js';

test('ALRT C14: a página consulta a cada 30 s e troca bloco e contador sem recarregar nem tocar nos campos', async () => {
  const page = openPage();
  Object.assign(page.els['#busca']!, { innerHTML: 'digitando' });
  page.state.next = answer([item('1:10', 'Ana')]);
  await page.start();
  assert.deepEqual(page.state.timers.map((t) => t.ms), [30_000]);
  assert.equal(page.els['#alert-count']!.textContent, '1');
  assert.equal(page.els['#alert-count']!.hidden, false);
  assert.match(page.els['#sem-resposta']!.innerHTML, /Ana espera/);

  page.state.next = answer([item('1:10', 'Ana'), item('2:20', 'Bia')]);
  await page.tick();
  assert.deepEqual(page.state.requests, ['/painel/sem-resposta', '/painel/sem-resposta']);
  assert.equal(page.els['#alert-count']!.textContent, '2');
  assert.match(page.els['#sem-resposta']!.innerHTML, /Bia espera/);

  page.state.next = answer([]);
  await page.tick();
  assert.equal(page.els['#alert-count']!.hidden, true);
  assert.equal(page.els['#busca']!.innerHTML, 'digitando');
  assert.deepEqual(page.state.went, []);
});

test('ALRT C15: consulta que falha mantém bloco e contador e a seguinte volta a tentar', async () => {
  const page = openPage();
  page.state.next = answer([item('1:10', 'Ana')]);
  await page.start();
  const shown = page.els['#sem-resposta']!.innerHTML;
  for (const failure of ['offline', 'error'] as const) {
    page.state.next = failure;
    await page.tick();
    assert.equal(page.els['#sem-resposta']!.innerHTML, shown, failure);
    assert.equal(page.els['#alert-count']!.textContent, '1', failure);
  }
  assert.deepEqual(page.state.went, []);
  page.state.next = answer([]);
  await page.tick();
  assert.equal(page.els['#alert-count']!.hidden, true);
});

test('ALRT C16: sessão expirada leva a página para /login', async () => {
  const page = openPage();
  await page.start();
  page.state.next = 'login';
  await page.tick();
  assert.deepEqual(page.state.went, ['/login']);
});

test('atualização: a aba que volta a ficar visível consulta na hora', async () => {
  const page = openPage();
  await page.start();
  await page.fireDocument('visibilitychange');
  assert.equal(page.state.requests.length, 2);
});
