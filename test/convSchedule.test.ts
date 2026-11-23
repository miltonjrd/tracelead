import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Cron } from 'croner';
import { openDb } from '../src/db/client.js';
import { runRetention } from '../src/jobs/retention.js';
import { recentRuns, runJob } from '../src/jobs/runs.js';
import { RETENTION_CRON } from '../src/jobs/scheduler.js';
import type { ContentStore } from '../src/services/conversations/contentStore.js';

test('agendamento: a retenção roda todo dia às 04:00 no fuso dos jobs', () => {
  const job = new Cron(RETENTION_CRON, { timezone: 'America/Sao_Paulo', paused: true });
  const next = job.nextRuns(3, new Date('2026-11-23T12:00:00Z'));
  assert.deepEqual(next.map((d) => d.toISOString()), ['2026-11-24T07:00:00.000Z', '2026-11-25T07:00:00.000Z', '2026-11-26T07:00:00.000Z']);
  job.stop();
});

test('retenção registrada em job_runs: sucesso grava ok com o resumo, falha grava erro sem lançar', async () => {
  const db = openDb(':memory:');
  const ok = await runJob(db, 'retention', null, () => runRetention(db, null));
  assert.equal(ok.ok, true);
  const broken = { sweepOrphans: () => { throw new Error('disco cheio'); }, deleteMessages: () => ({ rows: 0, audios: 0 }) } as unknown as ContentStore;
  const bad = await runJob(db, 'retention', null, () => runRetention(db, broken));
  assert.deepEqual(bad, { ok: false, detail: 'disco cheio' });
  const runs = await recentRuns(db, 'retention', null);
  assert.deepEqual(runs.map((r) => r.status).sort(), ['erro', 'ok']);
});
