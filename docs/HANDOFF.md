# Handoff — bynh.sa rebuild (read this first)

## Project
بيّنه (bynh.sa), a Saudi legal-consultation app's website. Goal: replace WordPress with one Next.js 15.5 app (Node server) +
PostgreSQL behind nginx, **without losing SEO rankings**, plus a secure admin dashboard at `admin.bynh.sa` for the blog and analytics.
Repo: https://github.com/AmrHamdy00/bynh-webapp (branch `main`). The org repo `Baeynh-app/new-bynh-webapp` is NOT usable (Claude GitHub App not installed there).

## User rules
- Design: modelled on the Ostack template (ostack.webflow.io) with Bynh tokens — navy `#083A51`, IBM Plex Sans Arabic, RTL. Never animate Arabic per letter; no Lenis.
- Copy is verbatim from bynh.sa — never invent marketing copy. Every old bynh.sa URL must keep working at its original address.
- External apps stay external: `bynh.go.link/1mPkZ` (app), `client.bynh.app`, `lawyers.bynh.app/register/step-one`, `wa.me/966920033469`.
- Short replies, results over explanations; the user sometimes writes in Egyptian Arabic. Security "to the max level". Don't push/PR unless asked (pushing to `main` of the repo above was requested and is the norm now).

## State (all done, tested, pushed)
- **Public site** reads posts from PostgreSQL (cached rendering, `revalidateTag('posts')` on publish). Yoast-identical metadata + JSON-LD,
  Yoast sitemap URLs (`/sitemap_index.xml`, `/post-sitemap.xml`, `/page-sitemap.xml`), `/feed/`, legacy WP URLs in `middleware.ts`.
- **SEO parity**: `seo/baseline.json` = snapshot of the live WordPress (489 URLs). `npm run seo:compare` → 0 blocking, 20 intended warnings.
- **Importer** `npm run import:wp`: 456 posts, Yoast SEO, page SEO (17 WP pages), 2177 media records, 33,262 files (5.4 GB) to `UPLOAD_DIR`
  at identical `/wp-content/uploads/...` paths. 14 files 404 on WordPress itself (already broken). Must run while WordPress is live.
- **Admin** (`app/admin`, only on `admin.*` host): argon2id + mandatory TOTP + recovery codes, hashed sessions, lockouts, nonce CSP, roles
  (admin/editor/author), audit log, users page. Posts (Tiptap 3 editor + HTML mode, sanitize-html allow-list, untouched imported HTML kept
  byte-for-byte, auto 301 on slug change/trash, scheduling, revisions, signed previews `/preview-draft/<id>/?t=`), media library (sharp re-encode),
  redirects, page SEO, leads (`/التسجيل/` form → `leads`, CSV export).
- **Analytics**: cookieless tracker `components/Tracker.tsx` → `/api/collect/` → `events`; reports: traffic, blog reading, clicks, 404s, funnels.
- **Deploy files**: `deploy/nginx.conf` (proxy + stale cache, uploads from disk), `deploy/bynh-web.service`, `scripts/deploy.sh`, `scripts/backup.sh`,
  `docker-compose.yml` (local DB). README has local + server steps. `npm audit --omit=dev` = 0 vulnerabilities.
- **Tests** (need running server + fresh account each, see README): `tests/admin-auth.e2e.mjs` (20 ✓), `tests/admin-content.e2e.mjs` (13 ✓),
  `tests/analytics.e2e.mjs` (18 ✓).

## Recreating the dev environment in a cloud session
Nothing outside git survives (DB, media). In a fresh container:
```bash
# PostgreSQL 16 is preinstalled as binaries:
PGD=/home/user/pgdata; mkdir -p $PGD && chown postgres $PGD
su postgres -c "/usr/lib/postgresql/16/bin/initdb -D $PGD -A scram-sha-256 --pwfile=<(echo devsuperpass) -E UTF8 --locale=C.UTF-8"
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $PGD -l $PGD/log -o '-c listen_addresses=127.0.0.1' start"
PGPASSWORD=devsuperpass psql -h 127.0.0.1 -U postgres -c "create role bynh login password 'bynh_dev_pw'"
PGPASSWORD=devsuperpass psql -h 127.0.0.1 -U postgres -c "create database bynh owner bynh"
cp .env.example .env.local   # APP_SECRET=$(openssl rand -base64 48), PUBLIC_ORIGIN=http://localhost:3000
npm install && npm run db:migrate
NODE_USE_ENV_PROXY=1 npm run import:wp -- --no-download   # records only (fast); drop the flag to fetch 5.4 GB of media (~25 min, run in background)
npm run build && npm start   # dashboard: http://admin.localhost:3000 ; npm run admin:create -- <user> "<name>" admin
```
Gotchas learned: the local PostgreSQL in the container stops when the container restarts (restart with pg_ctl as above); Node needs `NODE_USE_ENV_PROXY=1` to reach bynh.sa through the container proxy; don't use `redirect()` inside server actions
(behind proxies Next fetches the target over HTTP) — actions return `{ go }` and the client navigates; browsers send CRLF in form fields;
middleware and routes share caches only via `globalThis`; headless Chromium drops exit beacons (tracker also sends read milestones).

## Vercel staging (live)
- Vercel account `amrhamdy00` (Hobby plan), team `team_G25qtPPZX1Isx90JDGRSdvNX`. New project **`bynh-staging`** (`prj_OdguATcr4vy98lygkPkYaYmdeGxR`),
  linked to the GitHub repo — every push to `main` redeploys. The account's 11 other projects must not be touched.
- Addresses: https://bynh-staging.vercel.app (site) · https://bynh-staging-admin.vercel.app (dashboard, via `ADMIN_HOST`).
- Storage: Supabase Postgres `bynh-staging-db` (Frankfurt, free plan; pauses after ~1 week idle) — env `POSTGRES_URL` / `POSTGRES_URL_NON_POOLING`,
  read by `lib/db/url.ts`; Blob store `bynh-staging-media` (`BLOB_READ_WRITE_TOKEN`). An older suspended Supabase store `supabase-rose-island`
  belongs to something else — leave it alone.
- Env: `STAGING=1` (noindex header + robots disallow; canonicals stay on bynh.sa), `MEDIA_FALLBACK_ORIGIN=https://bynh.sa` (old images redirect to
  live WordPress), `APP_SECRET` (encrypted, generated directly into Vercel), `SITE_URL`, `PUBLIC_ORIGIN`, `TRUST_PROXY=1`,
  `AUTH_DISABLE_2FA=1` + `STAGING_ADMIN_USER=amr` + `STAGING_ADMIN_PASSWORD` (encrypted) — user asked to disable the authenticator on staging;
  the flag only works with STAGING=1. Build = `scripts/vercel-build.sh` (migrate → import if DB empty → staging admin password → next build), `vercel.json` region fra1.
- Vercel API access: env `VERCEL_TOKEN` in the cloud environment (Bearer token for api.vercel.com). Never print secrets.
- Verified on staging: 489 old URLs, 0 blocking SEO differences; noindex everywhere; admin 404 on the public host.
- Shareable write-up for the team: Claude Doc https://claude.ai/artifact/L6gjnq3woFQBe5xhfNQyhq (features, stack, server vs Vercel, architecture diagram).
  Screenshot tour: https://claude.ai/artifact/TpNyQy9ii3PcoTFMHetdqW. The user also keeps technical notes in Notion.

## Going to production on Vercel (if chosen)
1. Remove `STAGING`, `AUTH_DISABLE_2FA`, `STAGING_ADMIN_*` on production; authenticator back on.
2. Add `bynh.sa` as production domain; redirect `www` and `*.vercel.app` to it.
3. Copy the 5.4 GB of media into Blob at the same `/wp-content/uploads/...` paths (images must stop depending on WordPress).
4. Direct browser-to-Blob uploads (4.5 MB request limit); move in-memory rate limits (forms, collector) to Redis/DB; backups (Supabase Pro or pg_dump job).
5. Vercel Pro (Hobby is non-commercial). Data would be in Frankfurt — the user should confirm that's acceptable (PDPL).
6. Run the SEO compare against production before the DNS switch; submit `/sitemap_index.xml` in Search Console.

## Open items
1. Production host decision (own server vs Vercel) — asked in a comment on the Claude Doc; then go-live steps above or README "Deploy".
2. Google Search Console integration in the dashboard (needs a service account / access from the user).
3. Countries in analytics need nginx GeoIP (`X-Country-Code` header).
4. Real customer photos and an official logo SVG (hero avatars are stock; logo is `public/img/mark.png`).
5. The user said they have "many more requirements" — ask for them.
