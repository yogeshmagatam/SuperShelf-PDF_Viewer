import { sql } from 'drizzle-orm';
import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  bigserial,
  primaryKey,
  index,
  uniqueIndex
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const organizations = pgTable('organizations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** Subscription plan key from billing/plans.js: 'free', 'starter', 'pro', 'business'. */
  plan: text('plan').notNull().default('free'),
  /** 'none' (never subscribed), 'active', 'past_due', 'canceled'. */
  billingStatus: text('billing_status').notNull().default('none'),
  /** 'stripe' or 'razorpay'. */
  billingProvider: text('billing_provider'),
  billingCustomerId: text('billing_customer_id'),
  billingSubscriptionId: text('billing_subscription_id'),
  billingPeriodEnd: timestamp('billing_period_end', { withTimezone: true }),
  /** Version of the Terms and DPA the organization accepted, and when. */
  termsVersion: text('terms_version'),
  termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }),
  /** Set when an admin asks for deletion; the data is purged at deletionScheduledFor. */
  deletionRequestedAt: timestamp('deletion_requested_at', { withTimezone: true }),
  deletionScheduledFor: timestamp('deletion_scheduled_for', { withTimezone: true }),
  createdAt: createdAt()
});

/** Payment-provider webhook events already processed, so a redelivery is ignored. */
export const billingEvents = pgTable('billing_events', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  type: text('type').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow()
});

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull().default(''),
    avatar: text('avatar'),
    passwordHash: text('password_hash'),
    provider: text('provider').notNull().default('password'),
    disabled: boolean('disabled').notNull().default(false),
    createdAt: createdAt()
  },
  t => [uniqueIndex('users_email_idx').on(t.email)]
);

/** A user's role inside one organization: 'admin' or 'member'. */
export const memberships = pgTable(
  'memberships',
  {
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'),
    createdAt: createdAt()
  },
  t => [primaryKey({ columns: [t.orgId, t.userId] }), index('memberships_user_idx').on(t.userId)]
);

/** Login sessions, keyed by the SHA-256 of the cookie token. */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
  },
  t => [index('sessions_user_idx').on(t.userId), index('sessions_expires_idx').on(t.expiresAt)]
);

/** Server-to-server API keys. Only a SHA-256 hash of the key is stored. */
export const apiKeys = pgTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    keyHash: text('key_hash').notNull(),
    /** What the key may do: 'documents:read', 'tokens:create'. */
    scopes: jsonb('scopes').notNull().default(['documents:read', 'tokens:create']),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true })
  },
  t => [uniqueIndex('api_keys_hash_idx').on(t.keyHash), index('api_keys_org_idx').on(t.orgId)]
);

/**
 * One row per request made with an API key: the audit trail of which client used which key, from
 * where, and whether it was allowed. There is deliberately no foreign key to api_keys, so the
 * history stays readable after a key is revoked. Rows are purged after API_KEY_LOG_RETENTION_DAYS.
 */
export const apiKeyRequests = pgTable(
  'api_key_requests',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    keyId: text('key_id').notNull(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    method: text('method').notNull(),
    /** Path without the query string (query strings can carry tokens). */
    path: text('path').notNull(),
    status: integer('status').notNull(),
    ip: text('ip').notNull().default(''),
    userAgent: text('user_agent').notNull().default('')
  },
  t => [index('api_key_requests_key_at_idx').on(t.keyId, t.at), index('api_key_requests_org_at_idx').on(t.orgId, t.at)]
);

/**
 * Per-organization secrets that sign viewing tokens. The value is encrypted at rest (AES-256-GCM,
 * key derived from SUPERSHELF_SECRET_KEY) because HMAC needs the plaintext to sign and verify.
 * One secret is 'active' (signs new tokens); 'retired' ones still verify tokens already in circulation.
 */
export const orgSigningSecrets = pgTable(
  'org_signing_secrets',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    keyPrefix: text('key_prefix').notNull(),
    secretEnc: text('secret_enc').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: createdAt(),
    retiredAt: timestamp('retired_at', { withTimezone: true })
  },
  t => [
    index('org_signing_secrets_org_idx').on(t.orgId),
    uniqueIndex('org_signing_secrets_one_active_idx')
      .on(t.orgId)
      .where(sql`${t.status} = 'active'`)
  ]
);

export const documents = pgTable(
  'documents',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    storageKey: text('storage_key').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    numPages: integer('num_pages').notNull().default(1),
    isPublic: boolean('is_public').notNull().default(false),
    theme: text('theme').notNull().default('dark'),
    accentColor: text('accent_color').notNull().default('#01b3ef'),
    settings: jsonb('settings').notNull().default({}),
    /** 'processing' while background extraction runs, then 'ready' (or 'failed'). */
    status: text('status').notNull().default('ready'),
    viewCount: integer('view_count').notNull().default(0),
    leadCount: integer('lead_count').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  t => [index('documents_org_idx').on(t.orgId, t.createdAt)]
);

/** Extracted text, kept apart from documents so list queries stay small. */
export const documentTexts = pgTable('document_texts', {
  documentId: text('document_id')
    .primaryKey()
    .references(() => documents.id, { onDelete: 'cascade' }),
  text: text('text').notNull().default(''),
  pages: jsonb('pages').notNull().default([]),
  extractedAt: createdAt()
});

export const leads = pgTable(
  'leads',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    documentId: text('document_id').references(() => documents.id, { onDelete: 'set null' }),
    documentTitle: text('document_title').notNull().default(''),
    name: text('name').notNull().default(''),
    email: text('email').notNull(),
    company: text('company').notNull().default(''),
    role: text('role').notNull().default(''),
    capturedAtPage: integer('captured_at_page').notNull().default(1),
    /** The visitor ticked the consent box for this capture, and under which notice version. */
    consentAt: timestamp('consent_at', { withTimezone: true }),
    consentVersion: text('consent_version'),
    createdAt: createdAt()
  },
  t => [index('leads_org_idx').on(t.orgId, t.createdAt), index('leads_doc_idx').on(t.documentId)]
);

export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    sessionId: text('session_id').notNull(),
    type: text('type').notNull(),
    page: integer('page'),
    duration: integer('duration').notNull().default(0),
    query: text('query'),
    url: text('url'),
    device: text('device'),
    location: text('location'),
    /** Where the reader was: ISO country code and city, from services/geo.js. The IP address is never stored. */
    country: text('country'),
    city: text('city'),
    createdAt: createdAt()
  },
  t => [index('events_doc_idx').on(t.documentId, t.createdAt), index('events_org_idx').on(t.orgId, t.createdAt)]
);

/**
 * Who has a document open right now: one row per viewer load, refreshed by every event and by a
 * heartbeat. Only the "Live visitors" screen reads it; rows that stopped being refreshed are purged.
 */
export const viewerPresence = pgTable(
  'viewer_presence',
  {
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    sessionId: text('session_id').notNull(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    page: integer('page'),
    device: text('device'),
    country: text('country'),
    city: text('city'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow()
  },
  t => [
    primaryKey({ columns: [t.documentId, t.sessionId] }),
    index('viewer_presence_org_idx').on(t.orgId, t.lastSeenAt)
  ]
);

/** Outgoing webhooks. The secret signs every delivery (HMAC-SHA256). */
export const webhooks = pgTable(
  'webhooks',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    secret: text('secret').notNull(),
    events: jsonb('events').notNull().default([]),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt()
  },
  t => [index('webhooks_org_idx').on(t.orgId)]
);

export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: text('id').primaryKey(),
    webhookId: text('webhook_id')
      .notNull()
      .references(() => webhooks.id, { onDelete: 'cascade' }),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    event: text('event').notNull(),
    payload: jsonb('payload').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    responseStatus: integer('response_status'),
    lastError: text('last_error'),
    createdAt: createdAt(),
    deliveredAt: timestamp('delivered_at', { withTimezone: true })
  },
  t => [index('deliveries_hook_idx').on(t.webhookId, t.createdAt)]
);

/** Who did what, per organization. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    actorId: text('actor_id'),
    actorLabel: text('actor_label').notNull().default(''),
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: text('target_id'),
    meta: jsonb('meta').notNull().default({}),
    ip: text('ip'),
    createdAt: createdAt()
  },
  t => [index('audit_org_idx').on(t.orgId, t.createdAt)]
);

/**
 * Proof that an organization was erased, kept after the organization itself is gone. It holds
 * no personal data: an id, timestamps and counts.
 */
export const erasureLog = pgTable('erasure_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  orgId: text('org_id').notNull(),
  requestedAt: timestamp('requested_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
  details: jsonb('details').notNull().default({})
});

/** Durable job queue, consumed with SELECT ... FOR UPDATE SKIP LOCKED. */
export const jobs = pgTable(
  'jobs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull().default({}),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: createdAt()
  },
  t => [index('jobs_pending_idx').on(t.status, t.runAt)]
);

export const now = sql`now()`;
