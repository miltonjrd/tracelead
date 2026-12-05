import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assetUrl } from '../src/routes/static.js';
import { cssUrl } from '../web/lib/assets.js';

test('NPC-07 AC6: cssUrl() aponta para o estilo do Fastify, com o mesmo hash de assetUrl("app.css")', () => {
  assert.equal(cssUrl(), assetUrl('app.css'));
  assert.match(cssUrl(), /^\/static\/app\.css\?v=[0-9a-f]{10}$/);
});
