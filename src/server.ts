import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { openDb } from './db/client.js';
import { startInternalApi } from './internalApi.js';
import { startJobs } from './jobs/scheduler.js';
import { createBaileysSocket } from './services/baileysSocket.js';
import { openContentStore } from './services/conversations/contentStore.js';
import { WhatsAppSessions } from './services/whatsappSessions.js';

const config = loadConfig();
const db = openDb(config.databasePath);
// The sessions log through the app's logger, which only exists once the app is built.
const sessionLog = {
  info: (obj: object, msg: string) => app.log.info(obj, msg),
  warn: (obj: object, msg: string) => app.log.warn(obj, msg),
  error: (obj: object, msg: string) => app.log.error(obj, msg),
};
// Text and audio of "Conteúdo" stores live outside the main database; without a key nothing can be kept.
const contentStore = config.conversation.key
  ? openContentStore({ dbPath: config.conversation.dbPath, audioDir: config.conversation.audioDir, key: config.conversation.key })
  : null;
const sessions = new WhatsAppSessions(db, {
  contentStore,
  backfill: config.conversation.backfill ?? undefined,
  maxSessions: config.whatsapp.maxSessions,
  socketFactory: createBaileysSocket,
  log: sessionLog,
});
const app = await buildApp({ config, db, sessions, contentStore, logger: { level: process.env.LOG_LEVEL ?? 'info' } });

const stopJobs = config.enableJobs ? startJobs(db, config, app.log, contentStore) : () => {};

let reconcileTimer: NodeJS.Timeout | undefined;

async function shutdown(signal: string) {
  app.log.info(`${signal} recebido, encerrando`);
  stopJobs();
  clearInterval(reconcileTimer);
  await sessions.stopAll();
  await app.close();
  await internalApi?.close();
  db.$client.close();
  contentStore?.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ port: config.port, host: config.host });
const internalApi = await startInternalApi({
  token: config.internalApi.token,
  port: config.internalApi.port,
  host: config.host,
  db,
  sessions,
  contentStore,
  config,
  logger: { level: process.env.LOG_LEVEL ?? 'info' },
});

// Sessions open after the server is listening, so a slow WhatsApp never delays /health.
// The CLI runs in another process; reconcile() picks up a client switched away from Baileys.
void sessions.startAll();
reconcileTimer = setInterval(() => {
  void sessions.reconcile().catch((err) => app.log.error(err));
  void sessions.watchdog().catch((err) => app.log.error(err));
}, 60_000);
reconcileTimer.unref();
