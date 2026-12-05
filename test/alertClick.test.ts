import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

/** Runs public/sw.js with the given open windows and clicks a notification. */
async function click(paths: string[]) {
  const did: string[] = [];
  const windows = paths.map((path) => {
    const w = {
      url: `https://track.test${path}`,
      focus: async () => (did.push(`focus ${path}`), w),
      navigate: async (to: string) => (did.push(`navigate ${to}`), w),
    };
    return w;
  });
  const listeners: Record<string, (e: unknown) => void> = {};
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
    skipWaiting() {},
    clients: { claim: async () => {}, matchAll: async () => windows, openWindow: async (url: string) => void did.push(`open ${url}`) },
  };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, URL });
  let work: Promise<unknown> = Promise.resolve();
  listeners.notificationclick!({ notification: { close: () => did.push('close') }, waitUntil: (p: Promise<unknown>) => (work = p) });
  await work;
  return did;
}

test('ALRT C30: clicar na notificação foca ou abre o TraceLead em Contatos', async () => {
  assert.deepEqual(await click(['/painel/funil', '/painel']), ['close', 'focus /painel']);
  assert.deepEqual(await click(['/painel/resultados']), ['close', 'focus /painel/resultados', 'navigate /painel']);
  assert.deepEqual(await click(['/admin']), ['close', 'open /painel']);
  assert.deepEqual(await click([]), ['close', 'open /painel']);
});
