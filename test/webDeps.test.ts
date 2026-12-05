// What an install of the root package brings, read from the two lockfiles.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const entries = (lock: string) => Object.entries(read(lock).packages as Record<string, { dev?: boolean }>);
/** Every installed copy of a package, nested ones included. */
const copies = (lock: string, name: string) => entries(lock).filter(([path]) => path.endsWith(`node_modules/${name}`));

test('NPC-08 AC1: a instalação de produção da raiz não traz next, react nem playwright', () => {
  for (const name of ['next', 'react', 'react-dom']) assert.deepEqual(copies('package-lock.json', name), [], name);
  const playwright = copies('package-lock.json', 'playwright');
  assert.equal(playwright.length, 1);
  assert.equal(playwright[0]![1].dev, true);
});

test('NPC-08 AC2: o pacote do Next declara o que roda, sem playwright nem typescript', () => {
  const web = read('web/package.json');
  assert.deepEqual(Object.keys(web.dependencies).sort(), ['chart.js', 'next', 'react', 'react-dom']);
  for (const name of ['playwright', 'typescript']) assert.deepEqual(copies('web/package-lock.json', name).filter(([, p]) => !p.dev), [], name);
});
