import { Cron } from 'croner';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { clients } from '../db/schema.js';
import { syncAdSpend } from './adSpend.js';
import { runBackup } from './backup.js';
import { runRetention } from './retention.js';
import type { ContentStore } from '../services/conversations/contentStore.js';
import { clientGoogleAdsConfigured } from '../services/googleAdsSettings.js';
import { runJob } from './runs.js';

/** Conversation content retention: after the 03:00 backup, before the 06:00 ad spend. */
export const RETENTION_CRON = '0 4 * * *';

export function startJobs(db: Db, config: Config, log: FastifyBaseLogger, contentStore: ContentStore | null = null): () => void {
  const opts = { timezone: config.jobsTimezone, protect: true };

  const backup = new Cron('0 3 * * *', opts, async () => {
    const r = await runJob(db, 'backup', null, () => runBackup(db, config));
    log[r.ok ? 'info' : 'error']({ job: 'backup' }, r.detail);
  });

  const spend = new Cron('0 6 * * *', opts, async () => {
    const list = await db.select().from(clients).where(and(isNotNull(clients.googleAdsCustomerId), eq(clients.active, true)));
    for (const client of list) {
      if (!clientGoogleAdsConfigured(config, client)) continue;
      const r = await runJob(db, 'ad_spend', client.id, () => syncAdSpend(db, config, client));
      log[r.ok ? 'info' : 'error']({ job: 'ad_spend', clientId: client.id }, r.detail);
    }
  });

  // After the backup (03:00) and before the ad spend (06:00): the 60-day retention of conversation content.
  const retention = new Cron(RETENTION_CRON, opts, async () => {
    const r = await runJob(db, 'retention', null, () => runRetention(db, contentStore));
    log[r.ok ? 'info' : 'error']({ job: 'retention' }, r.detail);
  });

  return () => {
    retention.stop();
    backup.stop();
    spend.stop();
  };
}
