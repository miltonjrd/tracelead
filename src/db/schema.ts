import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// Portable to Postgres: explicit PKs, epoch-ms integers for timestamps, no SQLite-only types.

export const CONVERSATION_MODES = ['off', 'metrics', 'content'] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];

export const clients = sqliteTable('clients', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  publicKey: text('public_key').notNull().unique(),
  googleAdsCustomerId: text('google_ads_customer_id'),
  // Per-client Google Ads credentials/names; null falls back to the server-wide GOOGLE_ADS_* / CONVERSION_NAME_* env.
  googleAdsDeveloperToken: text('google_ads_developer_token'),
  googleAdsClientId: text('google_ads_client_id'),
  googleAdsClientSecret: text('google_ads_client_secret'),
  googleAdsRefreshToken: text('google_ads_refresh_token'),
  googleAdsLoginCustomerId: text('google_ads_login_customer_id'),
  conversionNameLead: text('conversion_name_lead'),
  conversionNameVenda: text('conversion_name_venda'),
  /** Business minutes a lead may wait before the unanswered-lead alert. */
  alertMinutes: integer('alert_minutes').notNull().default(30),
  whatsappPhoneNumberId: text('whatsapp_phone_number_id').unique(),
  whatsappMode: text('whatsapp_mode', { enum: ['baileys', 'cloud'] }).notNull().default('baileys'),
  // What is recorded of the store's chats: nothing, only who spoke and when, or also the text and audio.
  conversationMode: text('conversation_mode', { enum: CONVERSATION_MODES }).notNull().default('off'),
  conversationConsentBy: text('conversation_consent_by'),
  conversationConsentAt: integer('conversation_consent_at'),
  // JSON weekly schedule; null = the default (Mon-Sat 08:00-18:00).
  businessHours: text('business_hours'),
  timezone: text('timezone').notNull().default('America/Sao_Paulo'),
  currency: text('currency').notNull().default('BRL'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
});

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  clientId: integer('client_id').references(() => clients.id),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['admin', 'client'] }).notNull(),
  mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: integer('expires_at').notNull(),
    renewedAt: integer('renewed_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const clicks = sqliteTable(
  'clicks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    ref: text('ref').notNull(),
    gclid: text('gclid'),
    gbraid: text('gbraid'),
    wbraid: text('wbraid'),
    utmSource: text('utm_source'),
    utmMedium: text('utm_medium'),
    utmCampaign: text('utm_campaign'),
    utmTerm: text('utm_term'),
    utmContent: text('utm_content'),
    landingUrl: text('landing_url'),
    userAgent: text('user_agent'),
    ipHash: text('ip_hash'),
    campaignId: text('campaign_id'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('clicks_client_ref_idx').on(t.clientId, t.ref),
    index('clicks_client_gclid_idx').on(t.clientId, t.gclid),
    index('clicks_client_created_idx').on(t.clientId, t.createdAt),
  ],
);

export const ORIGENS = ['anuncio', 'site', 'maps', 'indicacao', 'passou_na_frente', 'desconhecida'] as const;
export type Origem = (typeof ORIGENS)[number];

export const CONTACT_STATUS = ['aberto', 'vendeu', 'nao_comprou'] as const;
export type ContactStatus = (typeof CONTACT_STATUS)[number];

/** A stage of a client's own sales funnel; a contact sits in at most one, independent of its sale status. */
export const funnelStages = sqliteTable(
  'funnel_stages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    position: integer('position').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('funnel_stages_client_pos_idx').on(t.clientId, t.position)],
);

export const contacts = sqliteTable(
  'contacts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    phone: text('phone').notNull(),
    name: text('name'),
    firstMessageAt: integer('first_message_at').notNull(),
    lastMessageAt: integer('last_message_at').notNull(),
    origem: text('origem', { enum: ORIGENS }).notNull(),
    clickId: integer('click_id').references(() => clicks.id),
    campanha: text('campanha'),
    status: text('status', { enum: CONTACT_STATUS }).notNull().default('aberto'),
    statusAt: integer('status_at').notNull(),
    exportadaEm: integer('exportada_em'),
    // Null = not categorised. Deleting a stage releases its contacts back to null.
    stageId: integer('stage_id').references(() => funnelStages.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('contacts_client_phone_idx').on(t.clientId, t.phone),
    index('contacts_client_last_msg_idx').on(t.clientId, t.lastMessageAt),
    // Lists order by first message; the last-message index above still serves the open-window filters.
    index('contacts_client_first_msg_idx').on(t.clientId, t.firstMessageAt),
  ],
);

export const sales = sqliteTable(
  'sales',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    contactId: integer('contact_id')
      .notNull()
      .references(() => contacts.id),
    valorCentavos: integer('valor_centavos').notNull(),
    soldAt: integer('sold_at').notNull(),
    marcadoPor: integer('marcado_por').references(() => users.id),
    exportadaEm: integer('exportada_em'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    index('sales_client_sold_idx').on(t.clientId, t.soldAt),
    index('sales_contact_idx').on(t.contactId),
  ],
);

// One row per conversion line written to a file; gclid/time/value are frozen so a file
// downloads identically later even if the sale is corrected afterwards.
export const exports = sqliteTable(
  'exports',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    tipo: text('tipo', { enum: ['lead', 'venda'] }).notNull(),
    referenciaId: integer('referencia_id').notNull(),
    arquivo: text('arquivo').notNull(),
    gclid: text('gclid'),
    gbraid: text('gbraid'),
    wbraid: text('wbraid'),
    conversaoEm: integer('conversao_em').notNull(),
    valorCentavos: integer('valor_centavos'),
    status: text('status', { enum: ['gerado', 'importado'] }).notNull().default('gerado'),
    exportadoEm: integer('exportado_em').notNull(),
  },
  (t) => [index('exports_client_arquivo_idx').on(t.clientId, t.arquivo)],
);

export const adSpend = sqliteTable(
  'ad_spend',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id),
    date: text('date').notNull(),
    campaignId: text('campaign_id').notNull(),
    campaignName: text('campaign_name').notNull(),
    costMicros: integer('cost_micros').notNull(),
    clicks: integer('clicks').notNull(),
    impressions: integer('impressions').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [uniqueIndex('ad_spend_client_date_campaign_idx').on(t.clientId, t.date, t.campaignId)],
);

export const jobRuns = sqliteTable(
  'job_runs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    job: text('job', { enum: ['backup', 'ad_spend', 'retention'] }).notNull(),
    clientId: integer('client_id').references(() => clients.id),
    status: text('status', { enum: ['rodando', 'ok', 'erro'] }).notNull(),
    detail: text('detail'),
    startedAt: integer('started_at').notNull(),
    finishedAt: integer('finished_at'),
  },
  (t) => [index('job_runs_job_started_idx').on(t.job, t.startedAt)],
);

/** Baileys login state (creds + signal keys), one row per key, per client. */
export const whatsappAuth = sqliteTable(
  'whatsapp_auth',
  {
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    value: text('value').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.key] })],
);

/**
 * Phones that already had a 1:1 chat with the store before TraceLead saw them: from the history WhatsApp
 * sends on pairing, or from asking the phone for a chat's earlier messages. Only the phone is kept.
 */
export const knownChats = sqliteTable(
  'known_chats',
  {
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    phone: text('phone').notNull(),
    source: text('source', { enum: ['historico', 'consulta'] }).notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.phone] })],
);

export const SENDERS = ['cliente', 'loja'] as const;
export type Sender = (typeof SENDERS)[number];
export const MESSAGE_KINDS = ['texto', 'audio', 'imagem', 'video', 'documento', 'figurinha', 'outro'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];
// nenhum = nothing kept; pendente = row written, content not yet; guardado = text/audio stored;
// apagado = removed by retention or "Limpar"; indisponivel = could not be stored; revogado = sender deleted it.
export const CONTENT_STATES = ['nenhum', 'pendente', 'guardado', 'apagado', 'indisponivel', 'revogado'] as const;
export type ContentState = (typeof CONTENT_STATES)[number];

/** One 1:1 chat between a store and a phone. Tied to `contacts` only by (client, phone), so it outlives a purged contact. */
export const conversations = sqliteTable(
  'conversations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    phone: text('phone').notNull(),
    startedBy: text('started_by', { enum: SENDERS }).notNull(),
    startedAt: integer('started_at').notNull(),
    firstClientAt: integer('first_client_at'),
    lastMessageAt: integer('last_message_at').notNull(),
    lastSender: text('last_sender', { enum: SENDERS }).notNull(),
  },
  (t) => [
    uniqueIndex('conversations_client_phone_idx').on(t.clientId, t.phone),
    index('conversations_client_started_idx').on(t.clientId, t.startedAt),
  ],
);

/** Who spoke, when and what kind of message. The text and audio live in the separate content store. */
export const conversationMessages = sqliteTable(
  'conversation_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    clientId: integer('client_id').notNull(),
    waId: text('wa_id').notNull(),
    sender: text('sender', { enum: SENDERS }).notNull(),
    sentAt: integer('sent_at').notNull(),
    kind: text('kind', { enum: MESSAGE_KINDS }).notNull(),
    content: text('content', { enum: CONTENT_STATES }).notNull().default('nenhum'),
    audioSeconds: integer('audio_seconds'),
    /** When WhatsApp said a message the store sent reached the lead's phone / was read by the lead (null: not known). */
    deliveredAt: integer('delivered_at'),
    readAt: integer('read_at'),
  },
  (t) => [
    uniqueIndex('conversation_messages_client_wa_idx').on(t.clientId, t.waId),
    index('conversation_messages_conv_sent_idx').on(t.conversationId, t.sentAt),
  ],
);

/** A phone the admin cleared or ignored: nothing more is recorded for it. */
export const conversationBlocks = sqliteTable(
  'conversation_blocks',
  {
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    phone: text('phone').notNull(),
    kind: text('kind', { enum: ['limpa', 'ignorada'] }).notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.phone] })],
);

/** "Não precisa responder": the wait of a lead is dismissed up to the last message the screen showed. */
export const leadWaitDismissals = sqliteTable(
  'lead_wait_dismissals',
  {
    clientId: integer('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    phone: text('phone').notNull(),
    upToAt: integer('up_to_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.phone, t.upToAt] })],
);

/**
 * A "Vendeu" or "Não comprou" that was later undone or marked again: the contact keeps only the last
 * `status_at`, and "Esperas acima do prazo" needs to know whether a lead was marked at an earlier instant.
 */
export const contactPastMarks = sqliteTable(
  'contact_past_marks',
  {
    contactId: integer('contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    clientId: integer('client_id').notNull(),
    markedAt: integer('marked_at').notNull(),
    endedAt: integer('ended_at').notNull(),
  },
  (t) => [index('contact_past_marks_client_idx').on(t.clientId, t.contactId)],
);

export const OPTION_KINDS = ['motivo', 'objecao', 'criterio'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];
export const RATINGS = ['fez', 'parcial', 'nao_fez', 'na'] as const;
export type Rating = (typeof RATINGS)[number];
export const LEAD_QUALITIES = ['bom', 'medio', 'ruim'] as const;
export type LeadQuality = (typeof LEAD_QUALITIES)[number];

/** Lists the admin picks from in a reading note; global, hidden rather than deleted so old notes keep their words. */
export const readingOptions = sqliteTable(
  'reading_options',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind', { enum: OPTION_KINDS }).notNull(),
    name: text('name').notNull(),
    position: integer('position').notNull(),
    hidden: integer('hidden', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('reading_options_kind_pos_idx').on(t.kind, t.position)],
);

export const readingNotes = sqliteTable('reading_notes', {
  conversationId: integer('conversation_id')
    .primaryKey()
    .references(() => conversations.id, { onDelete: 'cascade' }),
  leadQuality: text('lead_quality', { enum: LEAD_QUALITIES }),
  lossReasonId: integer('loss_reason_id').references(() => readingOptions.id),
  goodExample: integer('good_example', { mode: 'boolean' }).notNull().default(false),
  needsTraining: integer('needs_training', { mode: 'boolean' }).notNull().default(false),
  observation: text('observation'),
  updatedAt: integer('updated_at').notNull(),
});

export const readingNoteObjections = sqliteTable(
  'reading_note_objections',
  {
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    optionId: integer('option_id')
      .notNull()
      .references(() => readingOptions.id),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.optionId] })],
);

export const readingNoteCriteria = sqliteTable(
  'reading_note_criteria',
  {
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    optionId: integer('option_id')
      .notNull()
      .references(() => readingOptions.id),
    rating: text('rating', { enum: RATINGS }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.optionId] })],
);

export type Client = typeof clients.$inferSelect;
export type User = typeof users.$inferSelect;
export type Click = typeof clicks.$inferSelect;
export type FunnelStage = typeof funnelStages.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
export type Sale = typeof sales.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type ConversationMessage = typeof conversationMessages.$inferSelect;
export type ReadingOption = typeof readingOptions.$inferSelect;
export type ReadingNote = typeof readingNotes.$inferSelect;
