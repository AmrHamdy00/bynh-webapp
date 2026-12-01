# Handoff — bynh.sa rebuild (read this first)

## Project
بيّنه (bynh.sa), a Saudi legal-consultation app's website. Goal: replace WordPress with one Next.js 15.5 app (Node server) +
PostgreSQL behind nginx, **without losing SEO rankings**, plus a secure admin dashboard at `admin.bynh.sa` for the blog and analytics.
Repo: https://github.com/AmrHamdy00/bynh-webapp (branch `main`). The org repo `Baeynh-app/new-bynh-webapp` is NOT usable (Claude GitHub App not installed there).

## New UI (30 Nov 2026, full site from the user's "bynh-website" handover zip)
The design is a static HTML/CSS/JS site. `tools/port-design.mjs <zip>/bynh-website/site` ports it: it copies the CSS/JS/fonts/images
to `public/assets/`, makes `main.css` style `.h1` wherever it styles a hero `h1`, patches `blog.js` (list from `/blog-posts.json`,
posts at `/<slug>/`, pictures from the DB) and writes `components/design/markup.ts` (icon set, header/menu, footer, dock, and the
`<main>` of home, about, FAQ, contact, join-lawyer as raw HTML with links mapped to the live URLs). Re-run it when the user sends a new zip.
- Pages: `components/design/Frame.tsx` (header + main + footer + `Scripts.tsx`, which loads lenis → scroll.js → page scripts after
  hydration; earlier = hydration error 418). `components/design/pages.tsx` = about-us, contact-us, الأسئلة-الشائعة, طلب-تسجيل-محامي.
  Home = `app/(site)/page.tsx` (blog section from DB). Blog list `components/BlogList.tsx` (design's search/year chips/load more on page 1,
  plus a numbered pager; /المدونة/page/N/ keeps WordPress's 25 per page). Posts `components/Article.tsx` (design's post page around the
  untouched WP HTML; WP leftovers hidden and links blue in `public/assets/css/app.css`).
- Not in the design, kept as coded pages inside the design's header/footer (`components/Shell.tsx` + `inner.css`): استشارات-قانونية,
  خدمات-قانونية, التسجيل, legal pages, 404.
- SEO h1s (all = live): home h1 inside the line under the big number; about/join: the kicker becomes the h1 ("من نحن" /
  "طــلب تسجيــل محــامي") and the big headline is `<p class="h1">`; contact/FAQ/blog keep the headline as h1 with live wording,
  the trailing "." drawn by CSS (`.dot`). Compare after the port: 488 identical, 0 blocking (+ intended /training/ 301).
- Design README notes: font licence unverified; lawyer count inconsistent (٧٠٠٠ home, ١٥٠٠+ join/about, 4000 meta); about-page
  "values" and FAQ topics were written by the designer; the design's own FAQPage JSON-LD is not used (Yoast graph kept).

## User rules
- Design: the user's own site design (see "New UI") — navy `#083A51`, Thmanyah Serif Text, RTL, teal only (no gold). Never animate Arabic per letter. (The older Ostack/IBM Plex/no-Lenis rules applied to the previous design; the admin still uses IBM Plex.)
- SEO: every h1, title, description, canonical, OG and JSON-LD must match live bynh.sa; re-run the SEO compare after any public-page change.
- Article links in post bodies are blue (#1565C0); an article doesn't show the featured image when its content opens with its own image.
- Copy is verbatim from bynh.sa — never invent marketing copy. Every old bynh.sa URL must keep working at its original address.
- External apps stay external: `bynh.go.link/1mPkZ` (app), `client.bynh.app`, `lawyers.bynh.app/register/step-one`, `wa.me/966920033469`.
- Short replies, results over explanations; the user sometimes writes in Egyptian Arabic. Security "to the max level". Don't push/PR unless asked (pushing to `main` of the repo above was requested and is the norm now).

## State (all done, tested, pushed)
- **Public site** reads posts from PostgreSQL (cached rendering, `revalidateTag('posts')` on publish). Yoast-identical metadata + JSON-LD,
  Yoast sitemap URLs (`/sitemap_index.xml`, `/post-sitemap.xml`, `/page-sitemap.xml`), `/feed/`, legacy WP URLs in `middleware.ts`.
- **SEO parity (30 Nov, after the redesign)**: fresh snapshot of live bynh.sa (490 URLs) vs staging → **489 identical, 0 blocking, 1 intended**
  (`/training/` = empty WP page with a broken `[svt_training]` shortcode → 301 to `/`). Fixed on the way: homepage/about/blog h1 exactly as live
  (incl. tatweel), blog lists 25 posts per page like WordPress (`PER_PAGE`), `article:modified_time` only when modified ≠ published (Yoast),
  homepage keeps its modified time. Human-readable PDF: `docs/reports/bynh-seo-report-2026-11-30.pdf`.
  How to run: `NODE_USE_ENV_PROXY=1 node scripts/seo/snapshot.mjs --base https://bynh.sa --out seo/live-today.json` then
  `node scripts/seo/snapshot.mjs --base <site> --urls seo/live-today.json --out seo/staging.json` and
  `node scripts/seo/compare.mjs seo/live-today.json seo/staging.json`. `seo/baseline.json` (23 Nov) is the committed snapshot; others are gitignored.
  Note: bynh.sa was intermittently down (504/524) on 30 Nov; if the snapshot fails at wp-json, use `--urls seo/baseline.json`.
- **Importer** `npm run import:wp`: 457 posts (30 Nov), `--only-new` adds new WP posts without touching existing rows (staging builds run it
  every deploy via `scripts/vercel-build.sh`), Yoast SEO, page SEO (17 WP pages), 2177 media records, 33,262 files (5.4 GB) to `UPLOAD_DIR`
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

## Security (1 Dec 2026 review)
- **Database:** `scripts/db-lockdown.ts` runs after every migration (`npm run db:migrate`, Vercel build): RLS on every table (no policies),
  all grants revoked from PUBLIC and Supabase `anon`/`authenticated` (incl. default privileges). The app connects as the tables' owner,
  so it's unaffected; the script refuses to run otherwise. Applied on staging Supabase (19 tables). Optional extra: turn off the Data API
  in the Supabase dashboard (the app never uses it).
- **Post bodies:** `safePostHtml` (lib/sanitize.ts) — any body with script-capable markup goes through the strict allow-list at render
  (pages, feed, previews); today's 457 bodies are clean and pass through byte-for-byte.
- **Login:** password failures are limited per IP only (no account lock → no lock-out DoS by username); the per-account lock and the
  username limit apply to the authenticator step. Staging (2FA off) keeps the username limit.
- Public CSP (no nonce, pages are cached): `object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'; upgrade-insecure-requests`.
  Admin keeps its nonce + strict-dynamic CSP. `Next-Action` requests 404 on the public host. Admin IP allow-list trusts only X-Real-IP.
- nginx: uploads on both hosts refuse svg/html/js/xml…, nosniff + `default-src 'none'` CSP; importer never downloads such files.
- Authors can't rename existing tags or edit others' media; `/api/collect` rejects `//host` paths; upload errors don't leak internals.
- `cross-spawn` pinned ≥7.1.2 via overrides (npm audit --omit=dev = 0). Don't run `npm audit fix` blindly — it downgraded @types/node.
- Open: staging dashboard is public with password-only login (Vercel Deployment Protection or `ADMIN_ALLOWED_IPS` would close it);
  the bootstrap admin's temporary password appears in the first build log (sign in right after the first production deploy);
  the Supabase integration put unused secrets (service-role key, JWT secret) in the Vercel env — the app doesn't need them.

## Performance (1 Dec 2026)
- Pages are cached HTML everywhere: Vercel CDN (ISR, `x-vercel-cache: HIT`) or nginx `proxy_cache` (1 min, stale-while-updating, lock),
  so Node renders each URL about once a minute whatever the traffic. nginx's cache key ignores tracking params (utm_*, fbclid,
  gclid…), so ad/social clicks hit the cache. Measured locally (4 shared cores, load generator on the same box): nginx 1,200–1,900
  req/s at p99 ≈ 80–130 ms; Node alone 400–500 req/s.
- Images: `npm run media:webp` (also in deploy.sh; importer and admin uploads do it per file) writes `<file>.jpg.webp` beside JPEG/PNG
  uploads (~85–90% smaller); nginx and the uploads route serve it at the same URL to browsers that accept WebP (`Vary: Accept`).
  On Vercel, media is still the bynh.sa fallback until it's copied to Blob (then do the same conversion at copy time).
  Behind Cloudflare: Vary: Accept on images needs its "Vary for images" option, otherwise it may cache one variant.
- 3D hero only on devices with a real GPU and ≥4 cores/4 GB (patched into main.js by tools/port-design.mjs); others get the
  design's still picture. Design scripts are preloaded and run in order (async=false). Assets: 7-day cache + background revalidation
  (css/js have ?v= — bump in components/design/script-list.ts / Chrome.tsx CSS_V when a file changes).
- The admin's IBM Plex font loads only in the admin (app/admin/layout.tsx, `.admin-root`); public pages load only Thmanyah.
  The first screen of inner pages rises in by CSS (app.css), not waiting for site.js. Lighthouse (simulated slow 4G, staging):
  home 43→69 (TBT 146 s→0.5 s), about 76→81; blog/posts are held back by the WordPress JPEGs on staging (fixed by WebP + own media).
- nginx also: gzip for proxied responses, TLS session cache, open_file_cache, keepalive 64 to Node. Config validated with `nginx -t`
  and run end to end against the app.
- Next step at high traffic: analytics `events` grows by millions of rows/month — add daily rollups + raw-event retention before
  reports slow down.

## Analytics rollups + Docker (1 Dec 2026)
- **Rollups:** `analytics_daily` (one row per Riyadh day × kind × key) + `analytics_state` (migration 0002). `lib/analytics-agg.ts` is
  the single aggregation: the job stores it for finished days, reports compute it live for not-yet-rolled days (today), so reports are
  complete and consistent. `lib/analytics-rollup.ts` rolls up + deletes raw events older than `ANALYTICS_RAW_DAYS` (90), never before
  their day is rolled. Runs hourly in the Node server (`instrumentation.ts`), daily on Vercel (`vercel.json` cron → `/api/cron/analytics/`,
  needs `CRON_SECRET` in the Vercel env — **not set yet**, setting it via the API was refused by the permission check), or
  `npm run analytics:rollup`. Verified on 470k synthetic events: pageviews/clicks/404s identical to the old raw queries, 30-day report
  1.3 s → 0.14 s, unchanged after pruning. Visitor salt now rotates at Riyadh midnight (daily visitor sums exact). Funnels use raw events
  (last 90 days, noted on the page).
- **Docker:** `docker compose up -d --build` runs db (non-superuser app role via `docker/db-init.sh`), app (`docker/entrypoint.sh`:
  migrate + lockdown, first-start WordPress import, bootstrap admin, WebP, server), nginx (`docker/nginx/start.sh` adapts
  `deploy/nginx.conf`; cert = custom → Let's Encrypt → self-signed), certbot (auto issue/renew), backup (nightly DB + new uploads,
  14 days, `./backups`). Image is built without a DB (`BUILD_WITHOUT_DB`, `lib/db/cache.ts`; prerendered pages dropped). Settings:
  `.env.docker.example` → `.env`. Tested end to end in the cloud container (Docker Hub was rate-limited there; images were pulled from
  mirror.gcr.io and the proxy CA added via a test-only override — not needed on a normal server).
- Fixed on the way: reading-depth tracking on the redesigned post page; the registration honeypot widened the page on phones (RTL).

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
Gotchas learned: after importing into an empty local DB, `rm -rf .next` before building (Next's data cache keeps the empty page-SEO results); the local PostgreSQL in the container stops when the container restarts (restart with pg_ctl as above); Node needs `NODE_USE_ENV_PROXY=1` to reach bynh.sa through the container proxy; don't use `redirect()` inside server actions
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
6. Confirm with the owner: Thmanyah font licence for web use, the "٧٠٠٠ محامي" figure (meta description says 4000).
7. Vercel API: reading encrypted env values (e.g. the staging DB URL) was refused by the session's permission classifier — ask the user before needing it.
