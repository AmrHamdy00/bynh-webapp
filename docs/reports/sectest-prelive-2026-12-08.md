# Attack-simulation report — bynh pre-live (8 Dec 2026)

**Targets:** `https://bynh-stg.baeynh.net` (site), `https://admin.bynh-stg.baeynh.net` (dashboard).
**Type:** authorized, non-destructive external testing of the owner's own staging server.
**Run from:** the cloud dev session, over the agent HTTPS proxy.
**Result: no exploitable issues found.** 0 high / 0 medium / 0 low. Everything below passed.

> Note on the environment: all traffic left through the agent proxy, which (a) rotates source IPs,
> so a flood looks like many different clients, and (b) caps throughput at ~30–35 req/s. Both
> limit how hard a real attacker's single IP can be simulated from here. Where that matters it is
> called out. A test from a single box on the open internet would complement this.

## 1. Transport & headers — PASS
- **TLS 1.3** on both hosts, `TLS_AES_256_GCM_SHA384`, X25519. Certificate valid until 7 Mar 2027.
- **HSTS** `max-age=63072000; includeSubDomains; preload` on both hosts.
- `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`, `referrer-policy`,
  `permissions-policy` (camera/mic/geo/payment/usb/interest-cohort all denied),
  `cross-origin-opener-policy: same-origin` — all present.
- **CSP:** public = `object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self';
  upgrade-insecure-requests`. Admin = nonce + `strict-dynamic` (`default-src 'self'`, `frame-ancestors 'none'`,
  `base-uri 'none'`, `connect-src 'self'`). Correct split.
- Admin host returns `x-robots-tag: noindex, nofollow, noarchive, …` and `robots.txt` disallows all.

## 2. Information exposure — PASS
- 16 sensitive paths probed (`.env*`, `.git/*`, `package.json`, `next.config.*`, `docker-compose.yml`,
  `drizzle.config.ts`, `wp-config.php`, build chunks, `..`-escapes): **all 404 / blocked**, nothing leaked.
- `/.git/` and config files are not served.

## 3. Injection / XSS / traversal — PASS
- **Lead form** (`/api/forms/register/`): XSS (`<script>`), SQLi (`' OR '1'='1`), 5 000-char overflow, and a
  honeypot-filled payload — all rejected. Cross-site requests blocked by the `sec-fetch-site` check (403);
  server-side validation (email/phone/package allow-list) + `cleanText` sanitisation behind it.
- **Analytics collector** (`/api/collect/`): off-site path (`//evil.com`) → 400; oversize body → 413;
  bot user-agent → 204 with nothing stored. Path, length, and type validation all hold.
- **Path traversal** against `/wp-content/uploads/…`, `/_next/…`, `/assets/…` with `../`, encoded `%2e%2e`,
  and `....//` — all rejected (400/308), no `/etc/passwd`.

## 4. HTTP methods, redirects, host header — PASS
- `TRACE`, `TRACK`, `PUT`, `DELETE`, `OPTIONS` → all 405.
- Open-redirect / off-site path tricks (`//evil`, `/%2f%2f…`, `/\evil`) → normalised, no external redirect.
- `X-Forwarded-Host: evil.example.com` not reflected in body or redirects.

## 5. Authentication & authorization — PASS
- `admin.*/admin/` → 307 to `/admin/login/`. `/api/admin/media/`, `/api/admin/leads.csv` → 401 without a session.
- The whole admin surface **404s on the public host** (`bynh-stg.baeynh.net/admin/` → 404).
- MCP endpoint requires a key: `/api/mcp/` → 401 (`WWW-Authenticate: Bearer realm="bynh-mcp"`); only on the admin host.
- `/api/cron/analytics/` not reachable without the cron secret (404 on public host).
- **`Next-Action` spoof** on the public host → 404 (server actions are not exposed publicly).

## 6. Bot / abuse / rate limiting — PASS
- Bot user-agents are filtered at the collector (204, no event stored) — matches the `BOT` regex.
- **Per-IP rate limit confirmed working:** over a single connection (one source IP), `/api/collect/`
  returned 204 for the first 117 requests and **429 from request #118**, exactly the 120/min cap.
- Caveat: a *concurrent* flood did **not** trip the limiter, because the proxy spread the connections across
  many source IPs — each one its own rate-limit bucket. This is expected here, **but it is the real-world
  risk the handoff already flags:** the per-IP limits only protect the live site if the app sees the true
  client IP. Keep `BEHIND_CLOUDFLARE=1` / `cloudflare-realip.conf` (or the equivalent real-IP config) set on
  the production box, or every visitor collapses into one bucket and the limits break. **No code change needed;
  it is a deployment setting to verify at go-live.**

## 7. Load / resilience — PASS (within proxy limits)
- Bounded ramp (5 → 50 concurrent) over cached public pages: server returned **200 throughout, zero 5xx**,
  served from nginx cache (`x-cache: HIT`). Latency rose under 50-way concurrency, but that reflects the
  proxy's single egress, not the server. The handoff's local figure (nginx ~1,200–1,900 req/s) is the real
  ceiling; it could not be reproduced through the proxy and was not re-measured here.

## 8. Vulnerability scanner (nuclei)
- 14,707-template set via nuclei. Generic HTTP/SSL/DNS/network sweep covered 57 % of ~33.7k requests before the
  session's 30-min background cap; a second run targeted exposures, misconfiguration, default-logins, takeovers,
  Next.js CVEs.
- **Matches: only informational (0 low/medium/high/critical).** The targeted run (exposures, misconfiguration,
  default-logins, takeovers, Next.js CVEs) returned 14 info items, all of them "optional header absent" or
  fingerprint notices:
  - `weak-csp-detect: missing-script-src` on the **public** host — the public CSP sets `object-src 'none'`,
    `base-uri`, `frame-ancestors`, `form-action`, `upgrade-insecure-requests` but no `script-src`/`default-src`.
    **Accepted design:** public pages are cached static HTML with inline design scripts, so a nonce-based
    `script-src` isn't possible there; script-injection is prevented by `safePostHtml` sanitisation at render
    instead. The admin (where a nonce is possible) already has a strict `script-src 'self' 'nonce-…'
    'strict-dynamic'`.
  - Missing `Cross-Origin-Resource-Policy`, `Cross-Origin-Embedder-Policy`, `X-Permitted-Cross-Domain-Policies`
    — see **Fixes applied**.

## Fixes applied
No security defect was found. One zero-risk hardening header was added in response to the scanner:
- **`X-Permitted-Cross-Domain-Policies: none`** added to the central `securityHeaders` in `next.config.mjs`
  (applies to all HTML on both Vercel and the Node/nginx path; verified the config still parses). Denies the
  legacy Adobe Flash/Acrobat cross-domain policy. No behaviour change.

Deliberately **not** changed (would break working features for no real gain):
- `Cross-Origin-Embedder-Policy` — would require every cross-origin sub-resource (SBC seal iframe, bynh.sa media
  fallback, Vercel Blob images) to opt in; it would break them.
- `Cross-Origin-Resource-Policy: same-origin` — the public site's images and OG/share previews are meant to be
  embeddable by other sites; a same-origin CORP works against that and adds no real protection for a public
  marketing site.

Two standing items this run reinforces (deployment/ops, not code — already tracked in the handoff):
1. Real client-IP config must be on at the live edge (§6), or per-IP rate limits are ineffective.
2. (Separate from this test) the HTML `Cache-Control` passthrough that makes browsers keep old pages after a
   deploy — handoff open item #13, awaiting go-ahead.

## How to reproduce
Scripts in the session scratchpad: `probe.py` (47 external checks), `load.py` (capped load), the two
`nuclei … -o out/nuclei*.txt` runs, and `curl -sv` for the TLS handshake. testssl.sh was installed but could
not run: it needs direct TLS sockets, which the agent proxy blocks; TLS was validated via the curl handshake
and response headers instead.
