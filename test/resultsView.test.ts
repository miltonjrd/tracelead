// The menu of the Fastify screens. The cases of the results screen are in `resultsDto.test.ts` (the data)
// and in `web/results.test.ts` (the screen, which is Next's).
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('menu: Resultados fica entre Contatos e Funil e marca a página atual', async () => {
  const { panelNav } = await import('../src/views/panel.js');
  const labels = (nav: string) => [...nav.matchAll(/<a class="side-link[^"]*"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
  const results = String(panelNav('resultados'));
  assert.deepEqual(labels(results), ['Contatos', 'Resultados', 'Funil', 'WhatsApp']);
  assert.match(results, /<a class="side-link active" href="\/painel\/resultados" aria-current="page">Resultados<\/a>/);
  assert.equal(results.match(/aria-current/g)?.length, 1);
  assert.doesNotMatch(String(panelNav('contatos')), /side-link active" href="\/painel\/resultados"/);
});
