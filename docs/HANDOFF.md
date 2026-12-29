# Handoff — bynh.sa rebuild (read this first)

Last updated 9 Dec 2026. Everything below is done, tested and pushed to `main` unless listed under **Open items**.

## Project
بيّنه (bynh.sa), a Saudi legal-consultation app's website. Goal: replace WordPress with one Next.js 15.5 app (Node) + PostgreSQL behind
nginx, **without losing SEO rankings**, plus a secure dashboard at `admin.bynh.sa` (blog, SEO, redirects, analytics, leads, users).
Repo: https://github.com/AmrHamdy00/bynh-webapp (branch `main`; pushing to `main` is the norm). The org repo `Baeynh-app/new-bynh-webapp`
is NOT usable (Claude GitHub App not installed there). The README is the human guide (Docker setup, everyday tasks, go-live, troubleshooting).

## User rules
- Short replies, results over explanations. **Chat in English** (user's request, 7 Dec). Security "to the max level".
- Brand in visible text is written **بيّنــه** (shadda + kashida; `lib/brand.ts`, applied by `tools/port-design.mjs` on re-port).
  SEO titles/descriptions/OG/JSON-LD and URLs keep the live spelling (بينه).
- Design: the user's own site design (navy `#083A51`, Thmanyah Serif Text, RTL, teal only — no gold). Never animate Arabic per letter.
  The admin uses IBM Plex.
- SEO: every h1, title, description, canonical, OG and JSON-LD must match live bynh.sa; re-run the SEO compare after any public-page change.
  Every old bynh.sa URL must keep working at its original address.
- Copy is verbatim from bynh.sa (or the user's design) — never invent marketing copy. Article links in post bodies are blue (#1565C0);
  an article doesn't show the featured image when its content opens with its own image.
- External apps stay external: `bynh.go.link/1mPkZ` (app), `client.bynh.app`, `lawyers.bynh.app/register/step-one`, `wa.me/966920033469`.
- Every fix must work on both hosting options (Vercel and the Node server/Docker), not just one.

## Architecture (where things are)
| Area | Where |
|---|---|
| Design | Static site from the designer ("bynh-website" zip). `node tools/port-design.mjs <zip>/bynh-website/site` copies assets to `public/assets/`, patches `main.css` (`.h1`), `blog.js` (data from `/blog-posts.json`) and `main.js` (3D only on capable devices), and writes `components/design/markup.ts` (icons, header/menu, footer, dock, `<main>` of home/about/FAQ/contact/join). Bump `components/design/script-list.ts` versions / `CSS_V` in `components/Chrome.tsx` when assets change. |
| Pages | `components/design/Frame.tsx` (header+main+footer, scripts preloaded and run after hydration in order), `components/design/pages.tsx` (about-us, contact-us, الأسئلة-الشائعة, طلب-تسجيل-محامي), home `app/(site)/page.tsx`, blog list `components/BlogList.tsx` (25/page like WP + design's search/chips/load-more), posts `components/Article.tsx` (design's post page around the untouched WP HTML). Coded pages without a design (استشارات-قانونية, خدمات-قانونية, التسجيل, legal, 404) use `components/Shell.tsx` + `inner.css` inside the design's chrome. |
| SEO h1s | home h1 inside the line under the big number; about/join: kicker becomes the h1, headline is `<p class="h1">`; contact/FAQ/blog keep their headline as h1 with live wording, trailing "." via CSS `.dot`. |
| Data | `lib/db/schema.ts` (Drizzle; migrations in `drizzle/`, applied by `npm run db:migrate`, which also runs `scripts/db-lockdown.ts`). Cached reads in `lib/posts.ts`, `lib/feeds.ts`, `lib/seo.ts` via `lib/db/cache.ts` (`dbCache`; empty results in a DB-less Docker build). |
| Admin | `app/admin` (only on `admin.*` host / `ADMIN_HOST`): argon2id + mandatory TOTP + recovery codes, hashed sessions, nonce CSP, roles admin/editor/author, audit log, posts (Tiptap + HTML mode, sanitize-html), media (sharp), redirects, page SEO, leads, users, analytics, funnels. |
| Analytics | `components/Tracker.tsx` → `/api/collect/` → `events`. Daily rollups: `lib/analytics-agg.ts` (one aggregation, used to store finished days and to compute not-yet-rolled days live), `lib/analytics-rollup.ts` (rollup + delete raw events older than `ANALYTICS_RAW_DAYS`=90, never before their day is rolled), reports `lib/analytics.ts`. Runs hourly in the Node server (`instrumentation.ts`), daily on Vercel (cron → `/api/cron/analytics/`, needs `CRON_SECRET`), or `npm run analytics:rollup`. Funnels need raw events (last 90 days). Visitor salt rotates at Riyadh midnight. |
| Importer | `npm run import:wp` (457 posts, Yoast SEO, 17 pages' SEO, 2177 media records, 33k files / 5.4 GB at identical `/wp-content/uploads/...` paths). `--no-download` = records only; `--only-new` = add missing posts/files, never change existing rows. `--sync` = keep up with a still-edited WordPress: new posts; posts edited there since (skipped and listed if edited in the dashboard: a revision within 10 s of `modified_at`); changed slug → 301; posts the live site 301s (merged: WP keeps them published but noindex) → same redirect + unpublished. Runs at container start and every `WP_SYNC_HOURS` (6) from `docker/entrypoint.sh` and `docker/staging-start.sh`; `WP_SYNC=0` at go-live. Needs the old WordPress online. |
| Images | All media is in one private S3 bucket (`lib/s3.ts`, `S3_*` env); the database keeps only records with the unchanged `/wp-content/uploads/...` paths, which are also the object keys, under the folder `S3_PREFIX` (team bucket: `public`, world-readable; `mcp-staging/` stays outside it). `app/wp-content/uploads/[...path]/route.ts` streams from S3 (WebP copy `<file>.jpg.webp` to browsers that accept it, `Vary: Accept`; Range/ETag); nginx caches it. Old files → S3: `npm run import:wp -- --only-new` (from WordPress) or `npm run media:s3 [-- <folder>]` (folder, Vercel Blob rows, AI images still in the DB). `MEDIA_FALLBACK_ORIGIN` = redirect for files not in the bucket yet; empty it after the copy. `media:webp` = missing WebP copies only. |
| AI agents (MCP) | `/api/mcp/` on the admin host (Streamable HTTP, stateless, JSON): 13 read tools + 9 suggest tools (SEO of articles/pages, new article, article edit of any field, trash, tags/categories, redirect add/remove, image upload), guidelines resource, 3 prompts (`lib/mcp/`). Keys in `mcp_tokens` (SHA-256, read/suggest, expiry, revoke; dashboard `/admin/ai/` or `npm run mcp:key`). Suggestions in `seo_suggestions`, approved by editors at `/admin/suggestions/` (preview + paragraph diff; snapshot check → outdated; applied through `lib/post-write.ts`, the editor's own save code; new article: publish or draft). Staged images in `mcp_uploads`. **Sign in (OAuth 2.1, 9 Dec):** claude.ai / Claude Code add the plain `/api/mcp/` address, an admin signs in and approves at `/admin/connect/` (`lib/mcp/oauth.ts`, `app/oauth/*`, discovery in `middleware.ts`; issued keys are `mcp_tokens` rows, 1 h + rotating refresh, revocable at `/admin/ai/`). Guide: `docs/MCP.md`; tests `tests/mcp.e2e.mjs` 80/80, `tests/mcp-oauth.e2e.mjs` 31/31. |
| Article writes | `lib/post-write.ts` (`savePost`, `trashPosts`): the only code that writes posts, used by the dashboard editor and approved AI suggestions. New rows get ids from 1,000,000 up (`drizzle/0004`, importer) so the WordPress sync never collides with them. |
| Campaign pages | `/admin/landing/` (admin role only: raw HTML with scripts, not sanitized). Table `landing_pages`; `middleware.ts` rewrites `/<slug>/` to the internal `app/landing-page/[id]` (published slugs in memory, `lib/landing-map.ts`) and sets their own CSP (forms to any https) and COOP `unsafe-none` (GTM preview, Meta event setup). `lib/landing.ts` builds the document, `lib/landing-tools.ts` has the pixel snippets, `public/assets/js/landing.js` our analytics (keep in step with `components/Tracker.tsx`). Draft preview: signed `/landing-preview/<id>/`. Posts, redirects and campaign pages refuse each other's addresses. |
| SBC seal | `components/TrustSeal.tsx` in the public layout: Saudi Business Center "متجر موثّق" badge (floating iframe, bottom-left; lifted above the phone download bar in `app.css`). |
| Smooth scrolling | `public/assets/js/perf.js` (ours): `html.lite` on weak devices (hints + scroll-frame watchdog, remembered 30 days) → native scroll, no pinned hero, no 3D, no blur, no colour fade (`app.css`). `?lite` / `?full` to test. See Performance. |
| Hosting files | Docker: `Dockerfile`, `docker-compose.yml`, `docker/` (entrypoint, nginx start script, certbot, backup, db-init), `.env.docker.example`. Plain server: `deploy/nginx.conf` (also the source of the Docker nginx config), `deploy/cloudflare-realip.conf`, `deploy/bynh-web.service`, `scripts/deploy.sh`, `scripts/backup.sh`. Vercel: `vercel.json`, `scripts/vercel-build.sh`. |

## Owner copy changes (8 Dec 2026)
Comments from the owner, applied and pushed; kept in `tools/copy-edits.json` (re-applied by `tools/port-design.mjs` on a re-port):
home services buttons "ابدأ الخدمة", services order (الترافع والتوكيل first, swapped with دراسة قضية, also on /خدمات-قانونية/),
need finder "تحتاج استشارة؟" / "اختر استشارتك" / "أريد التحدث مع محامٍ الآن" first and selected, "جلسة" → "استشارة" where it means a
consultation (court hearings keep "حضور الجلسات"), no dot after "٧٠٠٠ محامي" and "انضم كمحامي", numbers strip on home AND About:
٤٠٠ ألف+ زيارة شهرياً / ٤٠ ألف+ تعليق إيجابي / ٩ / ١٠٠ ريال, hero line "أكثر من ٤٠٠ ألف زيارة", join page ٧٠٠٠+ محامي مسجل / ٢٠,٠٠٠
clients / ٣,٠٠٠ visits monthly (owner's figures), footer without logo. The user asks for changes as comment lists (often screenshots
in Arabic); confirm anything ambiguous, and don't push until the user says so when they ask to batch.

## Security (review 1 Dec 2026)
- DB: RLS on every table (no policies) + all grants revoked from PUBLIC and Supabase `anon`/`authenticated`; the app connects as the
  owner so it's unaffected (`scripts/db-lockdown.ts` refuses otherwise). Docker uses a non-superuser app role.
- Post bodies: `safePostHtml` (lib/sanitize.ts) — anything script-capable goes through the strict allow-list at render; clean bodies
  (all 457 today) pass byte-for-byte.
- Login: password failures limited per IP only (no lock-out DoS by username); per-account lock + username limit on the authenticator step.
- CSP: public = `object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'; upgrade-insecure-requests`; admin =
  nonce + strict-dynamic. `Next-Action` requests 404 on the public host; admin IP allow-list trusts only X-Real-IP.
- nginx: uploads on both hosts refuse svg/html/js/xml…, nosniff + `default-src 'none'`; importer skips such files. Behind Cloudflare,
  `cloudflare-realip.conf` / `BEHIND_CLOUDFLARE=1` is required (otherwise all visitors share Cloudflare's IP → broken rate limits/analytics).
- `cross-spawn` pinned ≥7.1.2 (overrides); `npm audit --omit=dev` = 0. Don't run `npm audit fix` blindly (it downgraded @types/node).

## Performance (1 Dec 2026)
- Cached HTML everywhere: Vercel CDN (ISR) or nginx `proxy_cache` (1 min, stale-while-updating, lock; cache key ignores utm/fbclid/gclid).
  Local load test: nginx 1,200–1,900 req/s at p99 ≈ 80–130 ms; Node alone 400–500 req/s.
- 3D hero only with a real GPU and ≥4 cores/4 GB; admin font only in the admin; inner pages' first screen revealed by CSS.
- Smooth scrolling on every device (4 Dec 2026): `public/assets/js/perf.js` (ours, runs before scroll.js) marks slow devices
  `html.lite` (data saver / <4 cores / <4 GB, or a frame watchdog: 2 of the first 6 windows of 60 scrolling frames with >25% late
  frames; remembered 30 days in localStorage). Lite = native scroll (no Lenis glide), no pinned home hero, no 3D, no backdrop blur,
  no page-wide colour fade (app.css). Test with `?lite` / `?full`; `bynhPerf.stats` shows the counts. Also for everyone: the home
  backdrop no longer changes root CSS variables every frame (only at ink flips), and Lenis no longer toggles `<html>` classes per scroll
  (each was a ~2,000-element restyle). main.js changes are re-applied by `tools/port-design.mjs` from `tools/main-js-speed.json`.
  Measure: scratchpad scripts were throwaway; method = Playwright + CDP `Emulation.setCPUThrottlingRate` 4 + `Input.synthesizeScrollGesture`,
  trace `UpdateLayoutTree` elementCount.
  Lighthouse on staging (mobile): home 43→75, about 76→90; blog/posts (~72) held back by WordPress JPEGs until media is self-hosted (WebP).

## Attack simulation (8 Dec 2026)
Non-destructive test of pre-live (Nuclei 14.7k templates, 47 own probes, bot/rate-limit, capped load): 0 vulnerabilities. Report
`docs/reports/sectest-prelive-2026-12-08.{md,pdf}`. Only change: `X-Permitted-Cross-Domain-Policies: none`. Reminder for go-live: the
real client IP must reach the app (`TRUST_PROXY=1` behind nginx, `BEHIND_CLOUDFLARE=1` behind Cloudflare) or per-IP limits merge.

## Verification
- SEO: `seo/baseline.json` (23 Nov, live site). Latest compare (local, 1 Dec): 489 URLs → 488 identical, 0 blocking, 1 intended
  (`/training/` = broken WP page → 301 to `/`). Run: `node scripts/seo/snapshot.mjs --base <site> --urls seo/baseline.json --out seo/x.json`
  then `node scripts/seo/compare.mjs seo/baseline.json seo/x.json`. Fresh live snapshot: `NODE_USE_ENV_PROXY=1 node scripts/seo/snapshot.mjs
  --base https://bynh.sa --out seo/live-today.json` (bynh.sa is sometimes 504/524; fall back to the baseline). PDF report: `docs/reports/`.
- E2E (running server + a fresh account each; `npm run admin:create -- <u> "<n>" admin`, then `ADMIN_USER=<u> ADMIN_PASS='<temp>' node tests/<file>`):
  `admin-auth.e2e.mjs` 20/20 (9 Dec), `admin-content.e2e.mjs` 13/13 (8 Dec, after the post-write refactor), `analytics.e2e.mjs` 18/18 (1 Dec), `mcp-oauth.e2e.mjs` 31/31 (9 Dec), `mcp.e2e.mjs` 81/81 (10 Dec; also needs
  `MCP_READ_KEY`/`MCP_SUGGEST_KEY` from `npm run mcp:key`, and `127.0.0.1 admin.localhost` in /etc/hosts for Node's fetch).
- Pre-live vs live bynh.sa (7 Dec): 479/489 identical; differences = articles still being edited on live (see Open items).
- 8 Dec, local with fresh data vs the 23 Nov baseline: 453/489 identical; the differences checked are live WordPress edits since
  (e.g. 4000 → 6000 lawyers in Yoast descriptions). A compare against a fresh live snapshot was started and stopped by the user:
  run it before go-live. Today's copy changes touch no title, description, canonical or h1.
- Docker stack tested end to end (build without DB, first start, import, pages via nginx, cache, admin host, WebP, analytics job, restart,
  backup + restore). In the cloud container Docker Hub is rate-limited: pull from `mirror.gcr.io/library/...` and tag locally, and build
  with a test-only override adding `/root/.ccr/ca-bundle.crt` + `network: host` (see /root/.ccr/README.md) — never commit that.

## Vercel staging (live)
- Account `amrhamdy00` (Hobby), team `team_G25qtPPZX1Isx90JDGRSdvNX`, project **`bynh-staging`** (`prj_OdguATcr4vy98lygkPkYaYmdeGxR`),
  auto-deploys every push to `main`. **Don't touch the account's 11 other projects.**
- https://bynh-staging.vercel.app (site) · https://bynh-staging-admin.vercel.app (dashboard via `ADMIN_HOST`).
- Supabase Postgres `bynh-staging-db` (Frankfurt, free; pauses after ~1 week idle) via `POSTGRES_URL`/`POSTGRES_URL_NON_POOLING`; Blob
  `bynh-staging-media` (no longer used by the code: set `S3_*`, run `npm run media:s3` against that database, then it can go). The suspended Supabase store `supabase-rose-island` belongs to something else — leave it.
- Env: `STAGING=1` (noindex + robots disallow; canonicals stay bynh.sa), `MEDIA_FALLBACK_ORIGIN=https://bynh.sa`, `APP_SECRET`, `SITE_URL`,
  `PUBLIC_ORIGIN`, `TRUST_PROXY=1`, `AUTH_DISABLE_2FA=1` + `STAGING_ADMIN_USER=amr` + `STAGING_ADMIN_PASSWORD` (user asked for no
  authenticator on staging; only works with STAGING=1). Build: `scripts/vercel-build.sh` (migrate + lockdown → import if empty /
  `--only-new` on staging → staging admin → next build).
- Vercel API: env `VERCEL_TOKEN` (Bearer for api.vercel.com). Never print secrets. Reading encrypted env values and creating env vars
  were refused by the session's permission classifier — ask the user to do those in the Vercel UI.
- Team write-up: Claude Doc https://claude.ai/artifact/L6gjnq3woFQBe5xhfNQyhq · screenshot tour https://claude.ai/artifact/TpNyQy9ii3PcoTFMHetdqW.
  The user also keeps technical notes in Notion.

## Team repo and pre-live server (Baeynh-app/bynh-website-FE-BE)
- The team deploys from their own repo `Baeynh-app/bynh-website-FE-BE` (branch `staging` auto-deploys via GitHub Actions →
  ECR → AWS SSM `docker compose pull/up` on their server, `/etc/bynh` holds compose + `.env` + nginx, which are not in any repo).
  Their image is `Dockerfile.staging`: start command `sh docker/staging-start.sh` (migrations → background WordPress sync → `next start`).
  Pre-live: https://bynh-stg.baeynh.net, dashboard https://admin.bynh-stg.baeynh.net.
- We have no access to that repo from here: the user uploads it as a zip and we hand back a zip. Procedure: unzip into the scratchpad,
  `git format-patch <last commit they have>..HEAD` in this repo, `git am --3way` onto their `staging` branch (identity Claude), check
  `diff -rq` against `git archive HEAD` (expected extra on their side: `.github/`, `.nvmrc`, `Dockerfile.staging`, `LICENSE`, README clone
  line), zip with LF line endings (`.gitattributes` forces LF; their Windows checkouts were CRLF and broke the shell scripts).
- 10 Dec: `bynh-website-FE-BE-20261210-links.zip` = the 9 Dec zip + the fix for dashboard "open" links (they opened on the admin
  host → 404; now `lib/public-origin.ts`: the site is the admin address without `admin.`, else PUBLIC_ORIGIN, else SITE_URL).
- Zip before that (9 Dec, `bynh-website-FE-BE-20261209-oauth.zip`) = their `staging` (which had ours up to `8726ad9`) + ours up
  to the OAuth sign-in commit (handoff notes, attack-simulation report + `X-Permitted-Cross-Domain-Policies`, MCP sign-in). Their own
  repo may already have newer commits: ask for a fresh zip before changing it again.
- They saw a script 404 after a deploy (old cached pages pointing at removed chunks): our Docker/deploy scripts are now add-only for
  static files, but their image-swap deploy + nginx in `/etc/bynh` needs an nginx cache purge (or no HTML caching) after deploy —
  suggested, not done (not in a repo we can reach).

## Recreating the dev environment in a cloud session
Nothing outside git survives (DB, media). Only when a task needs it:
```bash
PGD=/home/user/pgdata; mkdir -p $PGD && chown postgres $PGD
su postgres -c "/usr/lib/postgresql/16/bin/initdb -D $PGD -A scram-sha-256 --pwfile=<(echo devsuperpass) -E UTF8 --locale=C.UTF-8"
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $PGD -l $PGD/log -o '-c listen_addresses=127.0.0.1' start"
PGPASSWORD=devsuperpass psql -h 127.0.0.1 -U postgres -c "create role bynh login password 'bynh_dev_pw'"
PGPASSWORD=devsuperpass psql -h 127.0.0.1 -U postgres -c "create database bynh owner bynh"
cp .env.example .env.local   # APP_SECRET=$(openssl rand -base64 48), PUBLIC_ORIGIN=http://localhost:3000, MEDIA_FALLBACK_ORIGIN=https://bynh.sa
npm install && npm run db:migrate
NODE_USE_ENV_PROXY=1 npm run import:wp -- --no-download
npm run build && npm start   # dashboard: http://admin.localhost:3000
```
Gotchas: after importing into an empty DB, `rm -rf .next` before building; PostgreSQL stops when the container restarts (restart with
pg_ctl); Node needs `NODE_USE_ENV_PROXY=1` to reach bynh.sa; curl to local nginx needs `--noproxy '*'`; don't use `redirect()` in server
actions (they return `{ go }`); middleware and routes share caches only via `globalThis`; headless Chromium drops exit beacons and has a
software GPU (3D hero is skipped there by design); Lighthouse is installable with npm in the scratchpad (`CHROME_PATH=/opt/pw-browsers/chromium`).

## Open items
1. **`CRON_SECRET`** in the Vercel `bynh-staging` env (`openssl rand -hex 32`): still missing (checked 2 Dec). Until then staging
   reports are complete but raw events there are never pruned.
2. Production host decision (own server/Docker vs Vercel). Docker is ready (README §1). Vercel production would need: remove staging
   flags, add bynh.sa domain, copy media to S3, browser-to-S3 uploads (4.5 MB request limit), Redis/DB rate limits, backups, Vercel Pro, PDPL OK
   for Frankfurt.
3. Dashboards are public with password login: Vercel staging (2FA off there) and pre-live. `ADMIN_ALLOWED_IPS` or Deployment Protection
   would close them. Both are now hidden from crawlers (robots.txt + X-Robots-Tag on every admin-host answer).
4. The bootstrap admin's temporary password is printed in logs (build log on Vercel, `docker compose logs app`): sign in right away.
5. Unused Supabase secrets (service-role key, JWT secret) sit in the Vercel env; optionally turn off Supabase's Data API.
6. Google Search Console integration (dashboard and as MCP tools) needs a service account / access from the user.
7. Countries in analytics need GeoIP (`X-Country-Code` from nginx, or Cloudflare's `CF-IPCountry`).
8. Owner to confirm: Thmanyah font web licence; lawyer count (٧٠٠٠ home, ١٥٠٠+ join/about, 4000 / 6000 meta); real customer photos and
   an official logo SVG; about-page values and FAQ topics written by the designer.
9. Content cut-over: live WordPress is still edited daily. The sync now mirrors new/edited posts and live redirects automatically;
   before switching DNS: freeze WordPress, let one sync run, merge by hand any post listed "kept, edited in the dashboard", run the SEO
   compare against a fresh live snapshot, then `WP_SYNC=0`. Media migration to S3 must happen before WordPress is switched off
   (images currently 302 to bynh.sa).
10. MCP (blog management + sign-in): claude.ai's custom connector failed on pre-live ("Couldn't register with … sign-in service")
    because the server had no OAuth; sign-in added 9 Dec (zip 20261209-oauth). After the team deploys it: remove the old
    "Baeynh MCP" connector, add `https://admin.bynh-stg.baeynh.net/api/mcp/` (no key), Connect, sign in as an admin, allow.
    Not yet tried with the real claude.ai (tested locally with the official MCP client's OAuth code). Don't set `MCP_ALLOWED_IPS` if claude.ai / the Claude API connect. On Vercel, image uploads >~3 MB
    must use image_url (4.5 MB request limit).
13. Browsers kept old pages after deploys on pre-live (Next sends `s-maxage, stale-while-revalidate` and nginx passes it on).
    Proposed: nginx `proxy_hide_header Cache-Control; add_header Cache-Control "no-cache" always;` for HTML in
    `deploy/nginx.conf` and the team's `/etc/bynh` nginx. Waiting for the user's go-ahead.
11. Smooth-scrolling light mode: confirm on real devices (strong laptop stays full, weak one switches). The test container has no GPU,
    so the home page goes lite there even at normal speed.
12. The user mentioned more requirements over time; ask what's next.
