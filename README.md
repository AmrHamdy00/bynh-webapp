# bynh.sa — website and dashboard

The new bynh.sa: the public website and blog, plus a private dashboard at **admin.bynh.sa** for writing posts, managing
SEO and reading visitor analytics. It replaces WordPress completely while keeping every old address working, so Google
rankings are kept.

**What's inside:** a Next.js app (Node.js), a PostgreSQL database and nginx in front. Docker runs all of it with one
command, including HTTPS certificates and nightly backups.

---

## Contents

1. [Run it on a server with Docker](#1-run-it-on-a-server-with-docker) ← start here
2. [Everyday tasks](#2-everyday-tasks): updates, logs, backups, restore
3. [Before switching bynh.sa to the new site](#3-before-switching-bynhsa-to-the-new-site)
4. [Work on the code on your computer](#4-work-on-the-code-on-your-computer)
5. [Other ways to host it](#5-other-ways-to-host-it): plain server, Vercel test copy
6. [How it works](#6-how-it-works): SEO, security, analytics, performance, code map
7. [Troubleshooting](#7-troubleshooting)

---

## 1. Run it on a server with Docker

**You need:** a Linux server with [Docker](https://docs.docker.com/engine/install/) (2 CPUs and 4 GB RAM are plenty),
ports 80 and 443 open, and DNS records for `bynh.sa`, `www.bynh.sa` and `admin.bynh.sa` pointing to the server.

**Step 1 — get the code**

```bash
git clone https://github.com/AmrHamdy00/bynh-webapp.git && cd bynh-webapp
```

**Step 2 — fill in the settings**

```bash
cp .env.docker.example .env
nano .env
```

Fill in these lines (the file explains every other setting):

| Setting | What to put |
|---|---|
| `APP_SECRET` | run `openssl rand -base64 48` and paste the result. **Keep a copy somewhere safe.** |
| `DB_PASSWORD` | run `openssl rand -hex 24` and paste the result |
| `POSTGRES_ADMIN_PASSWORD` | run `openssl rand -hex 24` and paste the result |
| `S3_BUCKET`, `S3_REGION`, `S3_PREFIX`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | the S3 bucket (and the folder in it) that holds all images and files (the example values are placeholders) |
| `LETSENCRYPT_EMAIL` | your email, for the free HTTPS certificate |
| `ADMIN_BOOTSTRAP_USER` | the username of the first dashboard account, e.g. `amr` |

If the domain goes through Cloudflare (orange cloud), also set `BEHIND_CLOUDFLARE=1`.

**Step 3 — start**

```bash
docker compose up -d --build
```

The first start takes a few minutes. It:
- builds the site;
- creates and secures the database;
- copies all posts and SEO data from the old WordPress (it must still be online);
- creates your dashboard account;
- requests the HTTPS certificate.

**Step 4 — sign in**

```bash
docker compose logs app | grep -A4 "first admin"     # shows your one-time password
```

Open **https://admin.bynh.sa** and sign in with that username and password. You'll be asked to:
1. scan a QR code with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…);
2. save 10 recovery codes (shown only once);
3. choose your own password.

**Step 5 — copy the images to the S3 bucket (once, ~5 GB)**

```bash
docker compose exec app npm run import:wp -- --only-new     # WordPress → S3, with WebP versions; never changes existing posts
```

It can be run again at any time: files already in the bucket are skipped.

Until this is done, set `MEDIA_FALLBACK_ORIGIN=https://bynh.sa` in `.env` so images still load from the old site. Afterwards empty it:
every image on the site and in the dashboard then comes from S3.

**Updating a server that kept images on its own disk?** Copy them from the old Docker volume instead:

```bash
docker compose run --rm -v bynh_uploads:/old:ro --entrypoint npm app run media:s3 -- /old
```

That's it. The site is at https://bynh.sa.

### What runs (all automatic)

| Part | Job |
|---|---|
| `db` | PostgreSQL. Data lives in a Docker volume and survives restarts and updates. |
| `app` | The website and dashboard. On every start it updates the database safely. Every hour it summarizes analytics. While WordPress is still edited (`WP_SYNC=1`), it syncs articles from it at start and every 6 hours. |
| `nginx` | HTTPS, compression, page and image caching, blocking WordPress attack paths. |
| `certbot` | Gets the HTTPS certificate and renews it before it expires. |
| `backup` | Every night (~03:15 Riyadh) saves the database to `./backups`, keeping 14 days. |

---

## 2. Everyday tasks

| I want to… | Run |
|---|---|
| Update to the latest code | `git pull && docker compose up -d --build` |
| See what's happening | `docker compose ps` · `docker compose logs -f app` |
| Restart everything | `docker compose restart` |
| Add a dashboard user | in the dashboard: **المستخدمون** (or `docker compose exec app npm run admin:create -- <username> "<name>" editor`) |
| Back up right now | `docker compose exec backup sh -c 'pg_dump -h db -U bynh -d bynh -Fc -f /backups/db-manual.dump'` |
| Pull new posts from the old WordPress | `docker compose exec app npm run import:wp -- --no-download --only-new` |

**Backups:** `./backups/db-YYYY-MM-DD.dump` (database). Images are in S3: turn on versioning on the bucket,
so deleted or replaced files can be recovered. Copy the folder off the server regularly (e.g. to cloud storage). A backup kept only on the same server doesn't protect against
losing that server.

**Restore a backup** (replaces the current database):

```bash
docker compose stop app
docker compose exec -T db dropdb -U postgres bynh
docker compose exec -T db createdb -U postgres -O bynh bynh
docker compose exec -T db pg_restore -U postgres -d bynh --no-owner --role=bynh < backups/db-2026-12-01.dump
docker compose start app
```

**Never lose `APP_SECRET`.** It encrypts the authenticator codes. With a different secret, everyone has to set up
their authenticator again (an admin can reset it from the users page).

---

### Campaign pages (social media ads)

**صفحات الحملات** in the dashboard (admins only) makes stand-alone pages at `/<address>/`, without the site's design:

1. **صفحة جديدة**: give it a title and an address, then paste the HTML or load an `.html` file (a full page, or just the body).
2. Type the ids of the tracking tools you use: Google Tag Manager, Analytics, Google Ads, Meta, TikTok, Snapchat, X,
   LinkedIn. Any other tool's code goes in the two extra code boxes. A tool already inside Tag Manager shouldn't be added again.
3. Save, check **معاينة** (preview), then set the status to **منشورة** (published).

Changes reach visitors within about a minute. Changing a published address redirects the old one, so running ads keep
working. Pages are hidden from search engines unless you tick the box. Visits and clicks also appear in the dashboard's analytics.

### AI assistants (SEO)

An AI assistant such as Claude can read the site's SEO and suggest improvements that an editor approves in the dashboard.
Create a key under **وكلاء الذكاء الاصطناعي**, connect the assistant, and review its suggestions under
**اقتراحات الذكاء الاصطناعي**. Step-by-step guide: [docs/MCP.md](docs/MCP.md).

---

## 3. Before switching bynh.sa to the new site

1. Freeze edits in WordPress, let one article sync run (restart the app, or `docker compose exec app npx tsx scripts/import-wp.ts --no-download --sync`)
   and read its summary: articles listed as "kept, edited in the dashboard" have a newer WordPress version to merge by hand.
2. Run the SEO check (below) against the new server and make sure it says **0 blocking**.
3. Switch DNS, and set `WP_SYNC=0` (WordPress is gone). Then in Google Search Console, submit `https://bynh.sa/sitemap_index.xml`.
4. For the first weeks, check **روابط مكسورة** (broken links) in the dashboard and add redirects for anything listed.

**SEO check:** it compares every old address (about 490: posts, pages, blog pages, feed, sitemaps): status, title,
description, canonical, robots, Open Graph, dates, h1 and structured data.

```bash
npm run seo:snapshot -- --base https://<new-server> --urls seo/baseline.json --out seo/new.json
npm run seo:compare  -- seo/baseline.json seo/new.json --html seo/report.html     # open seo/report.html
```

`seo/baseline.json` is a snapshot of the live WordPress site. To take a fresh one:
`npm run seo:snapshot -- --base https://bynh.sa --out seo/live.json`.

---

## 4. Work on the code on your computer

You need Node.js 22 and Docker (for the database).

```bash
docker compose up -d db                          # just the database, on 127.0.0.1:5432
cp .env.example .env.local                       # set APP_SECRET (openssl rand -base64 48)
                                                 # and PUBLIC_ORIGIN=http://localhost:3000
npm install
npm run db:migrate                               # create the tables
npm run import:wp -- --no-download               # posts + SEO from bynh.sa (images: see below)
npm run admin:create -- me "My Name" admin       # prints a one-time password
npm run dev                                      # or: npm run build && npm start
```

Images come from the S3 bucket in `S3_*` (`.env` or `.env.local`). Until the old files are in it, set
`MEDIA_FALLBACK_ORIGIN=https://bynh.sa`. Copy them with `npm run import:wp -- --only-new` (from WordPress) or
`npm run media:s3 -- <folder>` (from a folder you already downloaded). Uploading needs a real bucket.

- Website: http://localhost:3000
- Dashboard: http://admin.localhost:3000 (works in any browser; `*.localhost` always means your own computer)

**Tests** (with the site running; each needs a fresh account, because repeated sign-ins trip the brute-force protection):

```bash
npm run admin:create -- t1 "Test" admin   # then: ADMIN_USER=t1 ADMIN_PASS='<printed password>' node tests/admin-auth.e2e.mjs
#  same for tests/admin-content.e2e.mjs and tests/analytics.e2e.mjs; tests/admin-landing.e2e.mjs needs an admin and an editor
```

**The design** comes from the designer's static site (the "bynh-website" handover). To bring in a new version:
`node tools/port-design.mjs <path-to>/bynh-website/site`. Then raise the version numbers in
`components/design/script-list.ts` (scripts) and `CSS_V` in `components/Chrome.tsx` (styles).

---

## 5. Other ways to host it

### A plain Linux server (no Docker)

The same pieces, installed by hand. The files are in `deploy/`.

1. Install Node 22, PostgreSQL 16 and nginx. Create a `bynh` user and put the code in `/opt/bynh-web`.
2. Create `.env.production` from `.env.example`. Set `TRUST_PROXY=1` plus a real `APP_SECRET`, `DATABASE_URL` and the `S3_*` settings.
3. `npm ci && npm run db:migrate && npm run build && mkdir -p static-next && cp -r .next/static/. static-next/` (nginx serves Next's files from `static-next/`). Then copy `deploy/bynh-web.service` to `/etc/systemd/system/`
   and run `systemctl enable --now bynh-web`.
4. Copy `deploy/nginx.conf` into nginx and get a certificate for the three names (e.g. with certbot).
   Behind Cloudflare, also include `deploy/cloudflare-realip.conf`. Then `nginx -t && systemctl reload nginx`.
5. Updates: `scripts/deploy.sh`. Backups: run `scripts/backup.sh` nightly from cron.

### Vercel (the current test copy)

Every push to `main` updates https://bynh-staging.vercel.app (dashboard: https://bynh-staging-admin.vercel.app).

- It never touches bynh.sa: pages are `noindex` and images load from the live site.
- Settings live in the Vercel project: the database comes from the Vercel integration; the `S3_*` settings and `STAGING=1`
  are set by hand. Files uploaded earlier to Vercel Blob are moved with `npm run media:s3` (run with that database's URL).
- The daily analytics summary there needs `CRON_SECRET` set in the project's environment variables
  (`openssl rand -hex 32`).

Limits of the test copy: uploads up to 4.5 MB, rate limits per server instance, data stored in Frankfurt.

---

## 6. How it works

### SEO is kept
- Every post keeps its address (`/<arabic-slug>/`), date, and the exact Yoast title, description, canonical, Open Graph
  and structured data. Pages and h1 headings match the old site.
- Sitemaps (`/sitemap_index.xml`, `/post-sitemap.xml`, `/page-sitemap.xml`) and `/feed/` are at their WordPress addresses.
- Old WordPress addresses lead somewhere sensible:
  - tag/category/author archives → the blog;
  - `/?s=` → blog search;
  - `/?p=123` → the post;
  - `/wp-admin` and `*.php` → "gone".
- Changing a post's address or deleting it adds a redirect automatically. You can manage redirects in the dashboard
  (**التحويلات**).

### Security
| Area | Protection |
|---|---|
| Sign-in | strong passwords (argon2id), a **required authenticator app**, single-use recovery codes, lock after repeated wrong codes |
| Dashboard | only on admin.bynh.sa (hidden on the public site), strict browser security rules (CSP), sessions expire after 30 min idle / 12 h |
| Roles | admin (everything) · editor (all content, SEO, redirects, leads) · author (own drafts only) |
| Content | post HTML is cleaned of scripts; uploaded images are re-encoded; SVG/HTML uploads refused |
| Campaign pages | may contain any script, so only admins can write them; they never open on the dashboard's address |
| Database | the app is the only thing that can read it (row-level security on every table, no public access) |
| Audit | every sign-in, publish, delete, role change and export is logged (**سجل النشاط**) |

### Analytics (private, no cookies)
The site counts visits itself. No Google Analytics, no cookies, no stored IP addresses. It records:
- pageviews and where visitors came from;
- devices;
- how far people read each article and how long they stayed;
- clicks: app download, WhatsApp, login…;
- registrations and broken links;
- funnels.

Every hour, finished days are summarized into daily totals, so reports stay fast. Detailed events are kept for 90 days
(`ANALYTICS_RAW_DAYS`), which only funnels need; the daily totals are kept forever.

### Performance
- **Pages are cached:** nginx (or Vercel's CDN) serves cached pages, so the app builds each page at most about once a
  minute however many people visit. Tested at over 1,000 pages per second on a small server.
- **Images:** a WebP copy, about 85% smaller, goes to browsers that support it, at the same address.
- **3D phones on the home page:** only on devices that can draw them smoothly.

### Code map
| Where | What |
|---|---|
| `app/(site)/` | public pages: home, inner pages, blog, posts at `/<slug>/` |
| `app/admin/` | the dashboard |
| `app/api/` | analytics collector, registration form, uploads, scheduled analytics job |
| `components/design/` | the designer's pages (markup from `tools/port-design.mjs`) and the blog/post layouts |
| `middleware.ts` | dashboard isolation, old WordPress addresses, redirects |
| `lib/` | database schema (`db/schema.ts`), sign-in (`auth/`), posts & SEO, analytics (`analytics*.ts`), images |
| `scripts/` | WordPress import, database lockdown, image WebP, analytics summary, backups, SEO check |
| `docker/`, `Dockerfile`, `docker-compose.yml` | the Docker setup |
| `deploy/` | nginx and systemd files for a plain server |
| `drizzle/` | database migrations (applied automatically) |

---

## 7. Troubleshooting

| Problem | What to do |
|---|---|
| `app` keeps restarting | `docker compose logs app`. Usually `APP_SECRET` is missing or the database password in `.env` changed after the first start. |
| Browser warns "not secure" | The certificate isn't issued yet. Check `docker compose logs certbot`: the three DNS names must point to the server and port 80 must be open. Or put your own certificate in `docker/certs/custom/` (`fullchain.pem`, `privkey.pem`). |
| No posts after the first start | The old WordPress wasn't reachable. Run `docker compose exec app npm run import:wp -- --no-download`. |
| Images missing, or uploads fail | Check the `S3_*` settings (`docker compose logs app` shows S3 errors). For old images: do step 5 of the setup, or set `MEDIA_FALLBACK_ORIGIN=https://bynh.sa` in `.env` and run `docker compose up -d`. |
| "Too many attempts" when signing in | Wait 15 minutes. It's the brute-force protection. |
| Lost the authenticator | Use one of your recovery codes, or ask another admin to reset it from **المستخدمون**. |
| A changed setting has no effect | Run `docker compose up -d` (a plain restart doesn't reread `.env`). |
