import { isAbsolute, relative, resolve } from 'node:path';

export interface Config {
  production: boolean;
  port: number;
  host: string;
  baseUrl: string;
  trustProxy: boolean;
  databasePath: string;
  backupDir: string;
  backupKeep: number;
  rcloneRemote: string;
  ipHashSecret: string;
  enableJobs: boolean;
  jobsTimezone: string;
  conversionNames: { lead: string; venda: string };
  meta: { appSecret: string; verifyToken: string };
  whatsapp: { maxSessions: number };
  /** API the Next app uses to reach the WhatsApp sessions; off while `token` is empty. */
  internalApi: { token: string; port: number; url: string };
  /** Where chat text and audio are kept; `key` is null when CONVERSATION_KEY is missing or not 64 hex characters. */
  conversation: { key: Buffer | null; dbPath: string; audioDir: string; backfill: { from: string; until: string } | null };
  googleAds: {
    developerToken: string;
    clientId: string;
    clientSecret: string;
    refreshToken: string;
    loginCustomerId: string;
    apiVersion: string;
  };
}

type Env = Record<string, string | undefined>;

function positiveInt(value: string, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function parseConversationKey(value: string): Buffer | null {
  return /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, 'hex') : null;
}

function isInside(dir: string, path: string): boolean {
  const rel = relative(resolve(dir), resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** A one-off window of local dates; both or neither. */
function parseBackfill(from: string | undefined, until: string | undefined): { from: string; until: string } | null {
  if (!from && !until) return null;
  const ok = (d: string | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!ok(from) || !ok(until) || from > until) {
    throw new Error('CONVERSATION_BACKFILL_FROM e CONVERSATION_BACKFILL_UNTIL devem ser datas AAAA-MM-DD, com FROM não depois de UNTIL');
  }
  return { from, until };
}

export function loadConfig(env: Env = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const get = (name: string, fallback = '') => env[name]?.trim() || fallback;

  const ipHashSecret = get('IP_HASH_SECRET', production ? '' : 'dev-only-secret');
  if (production && !ipHashSecret) throw new Error('IP_HASH_SECRET é obrigatório em produção');

  const backupDir = get('BACKUP_DIR', './data/backups');
  const conversation = {
    key: parseConversationKey(get('CONVERSATION_KEY')),
    dbPath: get('CONVERSATIONS_DB_PATH', './data/conversations.db'),
    audioDir: get('AUDIO_DIR', './data/audio'),
    backfill: parseBackfill(get('CONVERSATION_BACKFILL_FROM'), get('CONVERSATION_BACKFILL_UNTIL')),
  };
  // The daily backup copies BACKUP_DIR (and rclone sends it away): chat content must never live there.
  for (const [name, path] of [['CONVERSATIONS_DB_PATH', conversation.dbPath], ['AUDIO_DIR', conversation.audioDir]] as const) {
    if (isInside(backupDir, path)) throw new Error(`${name} não pode ficar dentro de BACKUP_DIR: o backup levaria as conversas`);
  }

  const baseUrl = get('BASE_URL', 'http://localhost:3000').replace(/\/$/, '');

  return {
    production,
    port: Number(get('PORT', '3000')),
    host: get('HOST', '0.0.0.0'),
    baseUrl,
    trustProxy: get('TRUST_PROXY', 'false') === 'true',
    databasePath: get('DATABASE_PATH', './data/tracker.db'),
    backupDir,
    backupKeep: Number(get('BACKUP_KEEP', '14')),
    rcloneRemote: get('RCLONE_REMOTE'),
    ipHashSecret,
    enableJobs: get('ENABLE_JOBS', 'true') === 'true',
    jobsTimezone: get('JOBS_TZ', 'America/Sao_Paulo'),
    conversionNames: {
      lead: get('CONVERSION_NAME_LEAD', 'Lead WhatsApp'),
      venda: get('CONVERSION_NAME_VENDA', 'Venda WhatsApp'),
    },
    whatsapp: { maxSessions: positiveInt(get('BAILEYS_MAX_SESSIONS'), 5) },
    conversation,
    internalApi: {
      token: get('INTERNAL_API_TOKEN'),
      port: positiveInt(get('INTERNAL_PORT'), 3001),
      url: get('INTERNAL_API_URL', `http://127.0.0.1:${positiveInt(get('INTERNAL_PORT'), 3001)}`).replace(/\/$/, ''),
    },
    meta: {
      appSecret: get('META_APP_SECRET'),
      verifyToken: get('META_VERIFY_TOKEN'),
    },
    googleAds: {
      developerToken: get('GOOGLE_ADS_DEVELOPER_TOKEN'),
      clientId: get('GOOGLE_ADS_CLIENT_ID'),
      clientSecret: get('GOOGLE_ADS_CLIENT_SECRET'),
      refreshToken: get('GOOGLE_ADS_REFRESH_TOKEN'),
      loginCustomerId: get('GOOGLE_ADS_LOGIN_CUSTOMER_ID').replace(/\D/g, ''),
      apiVersion: get('GOOGLE_ADS_API_VERSION', 'v25'),
    },
  };
}

export function googleAdsConfigured(config: Config): boolean {
  const g = config.googleAds;
  return Boolean(g.developerToken && g.clientId && g.clientSecret && g.refreshToken);
}
