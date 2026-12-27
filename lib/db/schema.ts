/**
 * PostgreSQL schema (Drizzle ORM). Replaces WordPress as the source of the blog, and holds the admin users,
 * sessions, audit log and first-party analytics.
 * Migrations: `npm run db:generate` (writes drizzle/*.sql) → `npm run db:migrate`.
 */
import { sql } from 'drizzle-orm';
import {
  pgTable, pgEnum, serial, bigserial, integer, bigint, smallint, text, boolean, timestamp, date, jsonb, primaryKey, index, uniqueIndex, customType,
} from 'drizzle-orm/pg-core';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/* ───────────── Admin users & security ───────────── */

export const roleEnum = pgEnum('role', ['admin', 'editor', 'author']);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull(),                 // stored lower-case
  displayName: text('display_name').notNull(),
  email: text('email'),
  passwordHash: text('password_hash').notNull(),        // argon2id
  role: roleEnum('role').notNull().default('author'),
  totpSecret: text('totp_secret'),                      // AES-256-GCM encrypted with APP_SECRET
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  totpLastStep: integer('totp_last_step'),              // blocks re-use of the same 30 s code
  failedCount: smallint('failed_count').notNull().default(0),
  lockedUntil: ts('locked_until'),
  disabled: boolean('disabled').notNull().default(false),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  passwordChangedAt: ts('password_changed_at').notNull().defaultNow(),
  lastLoginAt: ts('last_login_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('users_username_uq').on(t.username)]);

export const recoveryCodes = pgTable('recovery_codes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),                // sha256 (codes are random, high-entropy)
  usedAt: ts('used_at'),
}, (t) => [index('recovery_user_idx').on(t.userId)]);

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),                          // sha256(token) — the raw token only lives in the cookie
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  stage: text('stage', { enum: ['mfa', 'setup', 'full'] }).notNull(), // mfa = password ok, waiting for TOTP
  createdAt: ts('created_at').notNull().defaultNow(),
  lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  expiresAt: ts('expires_at').notNull(),
  ip: text('ip'),
  userAgent: text('user_agent'),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

export const loginAttempts = pgTable('login_attempts', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  username: text('username'),
  ip: text('ip'),
  kind: text('kind', { enum: ['password', 'totp', 'recovery'] }).notNull(),
  success: boolean('success').notNull(),
  at: ts('at').notNull().defaultNow(),
}, (t) => [index('attempts_ip_at_idx').on(t.ip, t.at), index('attempts_user_at_idx').on(t.username, t.at)]);

export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),                     // e.g. login, login_failed, post.update, user.create
  entity: text('entity'),
  entityId: text('entity_id'),
  data: jsonb('data'),
  ip: text('ip'),
  at: ts('at').notNull().defaultNow(),
}, (t) => [index('audit_at_idx').on(t.at)]);

/* ───────────── Content ───────────── */

export const postStatusEnum = pgEnum('post_status', ['draft', 'scheduled', 'published', 'trash']);

/** SEO fields per post/page — same set Yoast stored, so nothing search engines saw is lost. */
export type Seo = {
  title?: string; description?: string; canonical?: string; robots?: string;
  ogTitle?: string; ogDescription?: string; ogImage?: { url: string; width?: number; height?: number; type?: string };
  twitterTitle?: string; twitterDescription?: string; twitterImage?: string; focusKeyword?: string;
};

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),                        // WordPress ids are kept for imported posts
  slug: text('slug').notNull(),                         // decoded Arabic slug (URL: /<slug>/)
  status: postStatusEnum('status').notNull().default('draft'),
  title: text('title').notNull(),
  excerpt: text('excerpt').notNull().default(''),
  content: text('content').notNull().default(''),       // sanitized HTML
  coverMediaId: integer('cover_media_id').references(() => media.id, { onDelete: 'set null' }),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'set null' }),
  authorName: text('author_name').notNull().default('فريق بينه'),
  seo: jsonb('seo').$type<Seo>().notNull().default({}),
  schema: jsonb('schema'),                              // imported Yoast JSON-LD graph (null → generated)
  readingMinutes: smallint('reading_minutes'),
  publishedAt: ts('published_at'),
  modifiedAt: ts('modified_at').notNull().defaultNow(),
  createdAt: ts('created_at').notNull().defaultNow(),
  wpId: integer('wp_id'),
}, (t) => [
  uniqueIndex('posts_slug_uq').on(t.slug),
  index('posts_pub_idx').on(t.status, t.publishedAt),
]);

export const postRevisions = pgTable('post_revisions', {
  id: serial('id').primaryKey(),
  postId: integer('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  content: text('content').notNull(),
  excerpt: text('excerpt').notNull(),
  seo: jsonb('seo').$type<Seo>().notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  at: ts('at').notNull().defaultNow(),
}, (t) => [index('rev_post_idx').on(t.postId, t.at)]);

export const tags = pgTable('tags', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
}, (t) => [uniqueIndex('tags_slug_uq').on(t.slug)]);

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
}, (t) => [uniqueIndex('categories_slug_uq').on(t.slug)]);

export const postTags = pgTable('post_tags', {
  postId: integer('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
  tagId: integer('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.postId, t.tagId] })]);

export const postCategories = pgTable('post_categories', {
  postId: integer('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.postId, t.categoryId] })]);

export type MediaSize = { path: string; width: number; height: number };
export const media = pgTable('media', {
  id: serial('id').primaryKey(),
  path: text('path').notNull(),                         // public path, e.g. /wp-content/uploads/2024/06/x.jpg
  mime: text('mime').notNull(),
  width: integer('width'),
  height: integer('height'),
  bytes: integer('bytes'),
  alt: text('alt').notNull().default(''),
  title: text('title').notNull().default(''),
  sizes: jsonb('sizes').$type<Record<string, MediaSize>>().notNull().default({}),
  uploadedBy: integer('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: ts('created_at').notNull().defaultNow(),
  wpId: integer('wp_id'),
}, (t) => [uniqueIndex('media_path_uq').on(t.path)]);

/** Tracking ids of a campaign page; lib/landing.ts writes each tool's official snippet from them. */
export type Tracking = Partial<Record<'gtm' | 'ga4' | 'gads' | 'meta' | 'tiktok' | 'snapchat' | 'x' | 'linkedin', string>>;

/** Campaign (landing) pages: raw HTML made by an admin, served at /<slug>/ without the site's design. */
export const landingPages = pgTable('landing_pages', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull(),                         // decoded; never the same as a post or a site page
  title: text('title').notNull(),
  status: text('status', { enum: ['draft', 'published'] }).notNull().default('draft'),
  html: text('html').notNull().default(''),             // body only, or a full document. Not sanitized: admins only
  headCode: text('head_code').notNull().default(''),
  bodyCode: text('body_code').notNull().default(''),
  tracking: jsonb('tracking').$type<Tracking>().notNull().default({}),
  description: text('description').notNull().default(''),
  ogImage: text('og_image').notNull().default(''),
  indexable: boolean('indexable').notNull().default(false),
  updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('landing_slug_uq').on(t.slug)]);

export const redirects = pgTable('redirects', {
  id: serial('id').primaryKey(),
  fromPath: text('from_path').notNull(),                // decoded path, e.g. /old-slug/
  toPath: text('to_path').notNull().default(''),        // '' with code 410 = gone
  code: smallint('code').notNull().default(301),
  hits: integer('hits').notNull().default(0),
  lastHitAt: ts('last_hit_at'),
  note: text('note'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('redirects_from_uq').on(t.fromPath)]);

/* ───────────── Analytics (first-party, cookieless) ───────────── */

export const events = pgTable('events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  at: ts('at').notNull().defaultNow(),
  type: text('type').notNull(),                         // pageview | read | click | engage | notfound | form
  path: text('path').notNull(),
  title: text('title'),
  referrerHost: text('referrer_host'),
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  visitor: text('visitor').notNull(),                   // daily-rotating salted hash — not reversible, no cookie
  session: text('session'),                             // per-tab random id (sessionStorage), not personal
  device: text('device'),
  browser: text('browser'),
  os: text('os'),
  country: text('country'),
  label: text('label'),                                 // click target / form name
  value: integer('value'),                              // scroll % / seconds engaged
}, (t) => [
  index('events_at_idx').on(t.at),
  index('events_type_at_idx').on(t.type, t.at),
  index('events_path_idx').on(t.path, t.at),
  index('events_session_idx').on(t.session),
]);

/**
 * Daily totals of the events table, one row per (Riyadh day, kind, key) — what the reports read for past days, so they
 * stay fast however many events there are, and raw events can be deleted after ANALYTICS_RAW_DAYS (lib/analytics-rollup.ts).
 * Visitor ids rotate daily, so daily visitor counts add up exactly over a range. Metric columns by kind:
 *  total ('')        views=pageviews visitors sessions n1=one-page sessions n2=engaged seconds n3=sessions with engagement
 *  path|source|device|browser|os|country|campaign   views visitors (path: label=title)
 *  read (path)       sessions=sessions that scrolled n1=sum of max depth % n3=sessions reaching 90 %
 *  engage (path)     sessions n2=engaged seconds
 *  click_kind        views=clicks visitors · click_label (kind|text) views · click_page (path) views n1=app downloads
 *  notfound (path)   views=hits label=top referrer last_at
 */
export const analyticsDaily = pgTable('analytics_daily', {
  day: date('day').notNull(),
  kind: text('kind').notNull(),
  key: text('key').notNull(),
  views: integer('views').notNull().default(0),
  visitors: integer('visitors').notNull().default(0),
  sessions: integer('sessions').notNull().default(0),
  n1: bigint('n1', { mode: 'number' }).notNull().default(0),
  n2: bigint('n2', { mode: 'number' }).notNull().default(0),
  n3: bigint('n3', { mode: 'number' }).notNull().default(0),
  label: text('label'),
  lastAt: ts('last_at'),
}, (t) => [primaryKey({ columns: [t.day, t.kind, t.key] }), index('analytics_daily_kind_day_idx').on(t.kind, t.day)]);

/** Single row: the last Riyadh day whose events are in analytics_daily. */
export const analyticsState = pgTable('analytics_state', {
  id: smallint('id').primaryKey().default(1),
  rolledThrough: date('rolled_through'),
  prunedBefore: ts('pruned_before'),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const funnels = pgTable('funnels', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  steps: jsonb('steps').$type<{ type: 'pageview' | 'click' | 'form'; match: string; label: string }[]>().notNull(),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: ts('updated_at').notNull().default(sql`now()`),
});

/* ───────────── Form submissions (e.g. /التسجيل/) ───────────── */

export const leads = pgTable('leads', {
  id: serial('id').primaryKey(),
  form: text('form').notNull(),
  data: jsonb('data').$type<Record<string, string>>().notNull(),
  status: text('status', { enum: ['new', 'contacted', 'closed', 'spam'] }).notNull().default('new'),
  at: ts('at').notNull().defaultNow(),
}, (t) => [index('leads_at_idx').on(t.at)]);

/* ───────────── SEO of the coded pages (home, about, services…) — imported from Yoast, editable in admin ───────────── */

export const pageSeo = pgTable('page_seo', {
  path: text('path').primaryKey(),                      // decoded, e.g. /about-us/ or /استشارات-قانونية/
  name: text('name').notNull(),
  seo: jsonb('seo').$type<Seo>().notNull().default({}),
  ogType: text('og_type').notNull().default('article'),
  schema: jsonb('schema'),
  publishedAt: ts('published_at'),
  modifiedAt: ts('modified_at').notNull().defaultNow(),
  wpId: integer('wp_id'),
});

/* ───────────── AI agents (MCP): access keys and the SEO suggestions they make ───────────── */

/** Keys AI agents use to reach /api/mcp. Only the SHA-256 of a key is stored; the key itself is shown once. */
export const mcpTokens = pgTable('mcp_tokens', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),                         // what the admin called it, e.g. "Claude, weekly SEO review"
  tokenHash: text('token_hash').notNull(),
  hint: text('hint').notNull(),                         // last 4 characters, to tell keys apart
  scope: text('scope', { enum: ['read', 'suggest'] }).notNull().default('read'),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),   // who created it
  createdAt: ts('created_at').notNull().defaultNow(),
  lastUsedAt: ts('last_used_at'),
  expiresAt: ts('expires_at'),
  revokedAt: ts('revoked_at'),
  // set when the key came from "sign in with your dashboard account" (OAuth) instead of being created by hand:
  // the key then lives one hour and is renewed with the refresh token (rotated on every use)
  clientId: text('client_id').references(() => oauthClients.id, { onDelete: 'set null' }),
  refreshHash: text('refresh_hash'),
  refreshExpiresAt: ts('refresh_expires_at'),
}, (t) => [uniqueIndex('mcp_tokens_hash_uq').on(t.tokenHash), uniqueIndex('mcp_tokens_refresh_uq').on(t.refreshHash)]);

/** Apps that registered themselves to offer "sign in" (OAuth dynamic client registration), e.g. claude.ai's connector. */
export const oauthClients = pgTable('oauth_clients', {
  id: text('id').primaryKey(),                          // client_id
  name: text('name').notNull(),
  redirectUris: jsonb('redirect_uris').$type<string[]>().notNull(),   // only claude.ai / claude.com / this computer
  secretHash: text('secret_hash'),                      // only for apps that asked for a client secret
  createdAt: ts('created_at').notNull().defaultNow(),
});

/** One-time codes handed to the app after an admin approved it: 10 minutes, single use, bound to a PKCE challenge. */
export const oauthCodes = pgTable('oauth_codes', {
  codeHash: text('code_hash').primaryKey(),
  clientId: text('client_id').notNull().references(() => oauthClients.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  redirectUri: text('redirect_uri').notNull(),
  codeChallenge: text('code_challenge').notNull(),
  scope: text('scope', { enum: ['read', 'suggest'] }).notNull(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
});

/** Changes an agent proposes (SEO, articles, tags, redirects). Nothing reaches the site until an editor approves it in the dashboard. */
export const seoSuggestions = pgTable('seo_suggestions', {
  id: serial('id').primaryKey(),
  kind: text('kind', { enum: ['post_seo', 'page_seo', 'redirect', 'redirect_remove', 'post_create', 'post_update', 'post_trash', 'term'] }).notNull(),
  target: text('target').notNull(),                     // post slug, page path, the redirect's "from" path, or tag:/category:<slug>
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
  current: jsonb('current').$type<Record<string, unknown>>().notNull().default({}),   // what was live when suggested
  proposed: jsonb('proposed').$type<Record<string, unknown>>().notNull(),
  reason: text('reason').notNull().default(''),
  status: text('status', { enum: ['pending', 'approved', 'rejected', 'outdated'] }).notNull().default('pending'),
  tokenId: integer('token_id').references(() => mcpTokens.id, { onDelete: 'set null' }),
  createdAt: ts('created_at').notNull().defaultNow(),
  decidedBy: integer('decided_by').references(() => users.id, { onDelete: 'set null' }),
  decidedAt: ts('decided_at'),
}, (t) => [index('seo_sugg_status_idx').on(t.status, t.createdAt)]);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

/**
 * Images an agent sent (upload_image) for an article it proposes. The file waits in the media bucket (storage_key, not
 * publicly served) until the suggestion that uses it is approved: then it goes through the normal media pipeline (re-encoded, sizes, WebP) into the library.
 * Unused ones are deleted after a few days.
 */
export const mcpUploads = pgTable('mcp_uploads', {
  id: serial('id').primaryKey(),
  tokenId: integer('token_id').references(() => mcpTokens.id, { onDelete: 'set null' }),
  filename: text('filename').notNull(),
  alt: text('alt').notNull().default(''),
  mime: text('mime').notNull(),
  width: integer('width'),
  height: integer('height'),
  bytes: integer('bytes').notNull(),
  storageKey: text('storage_key'),                      // key in the bucket, mcp-staging/<uuid>
  data: bytea('data'),                                  // only rows from before S3 (moved by `npm run media:s3`)
  mediaId: integer('media_id').references(() => media.id, { onDelete: 'set null' }),   // set once approved
  createdAt: ts('created_at').notNull().defaultNow(),
});
