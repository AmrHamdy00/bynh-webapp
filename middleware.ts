/**
 * Runs before every request (Node.js runtime):
 *  1. admin.bynh.sa → the /admin app; the public host never serves /admin or admin APIs.
 *  2. Old WordPress addresses (tag/category/author archives, ?s= search, ?p= ids, wp-admin…) → their new home.
 *  3. Campaign pages made in the admin.
 *  4. Redirects managed in the admin (slug changes, removed pages) — 301/302/410.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { redirectMap, countHit, slugForWpId } from '@/lib/redirects';
import { landingAt } from '@/lib/landing-map';
import { originOf, protectedResourceMetadata, authServerMetadata } from '@/lib/mcp/metadata';

const ADMIN_PREFIX = '/admin';
const BLOG = '/المدونة/';
// admin.bynh.sa in production; on a test copy without subdomains set ADMIN_HOST (e.g. bynh-admin-staging.vercel.app)
const isAdminHost = (host: string) => host.split(':')[0].startsWith('admin.') || (!!process.env.ADMIN_HOST && host === process.env.ADMIN_HOST);
const STAGING = process.env.STAGING === '1';
const noindex = (r: NextResponse) => { if (STAGING && !r.headers.has('X-Robots-Tag')) r.headers.set('X-Robots-Tag', 'noindex, nofollow'); return r; };
/* The dashboard is never indexed, cached, archived or previewed by any crawler: every answer on the admin host carries
   this header (pages, logins, redirects, 404s, 403s), its robots.txt disallows everything, and its pages say the same
   in <meta name="robots">. Nothing on the public site links to it or names it. */
const ADMIN_ROBOTS = 'noindex, nofollow, noarchive, nosnippet, noimageindex';
const hidden = (r: NextResponse) => { r.headers.set('X-Robots-Tag', ADMIN_ROBOTS); return r; };
/* Campaign pages carry outside tools: forms may post to other https sites (mailing lists, CRMs), and the page keeps its
   link to the window that opened it, which Google Tag Manager's preview and Meta's event setup need. */
const landingHeaders = (r: NextResponse) => {
  r.headers.set('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self' https:; upgrade-insecure-requests");
  r.headers.set('Cross-Origin-Opener-Policy', 'unsafe-none');
  return r;
};
const enc = (p: string) => p.split('/').map((x) => encodeURIComponent(x)).join('/');

export async function middleware(req: NextRequest) {
  return noindex(await handle(req));
}

async function handle(req: NextRequest): Promise<NextResponse> {
  const url = req.nextUrl;
  const host = req.headers.get('host') || '';
  let path = url.pathname;
  try { path = decodeURIComponent(path); } catch {}

  /* 1. admin host */
  if (isAdminHost(host)) {
    if (path === '/robots.txt') return hidden(new NextResponse('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } }));
    if (path === '/' ) return hidden(NextResponse.redirect(new URL('/admin/', url)));
    // "sign in" for AI apps (OAuth, lib/mcp/oauth.ts): discovery documents answered here, endpoints under /oauth/
    if (path.startsWith('/.well-known/oauth-protected-resource') || path.startsWith('/.well-known/oauth-authorization-server') || path.startsWith('/.well-known/openid-configuration')) {
      const origin = originOf(req.headers);
      const body = path.startsWith('/.well-known/oauth-protected-resource') ? protectedResourceMetadata(origin) : authServerMetadata(origin);
      return hidden(NextResponse.json(body, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } }));
    }
    if (path.startsWith('/oauth/')) { const r = NextResponse.next(); r.headers.set('Cache-Control', 'no-store'); return hidden(r); }
    const ok = path.startsWith(ADMIN_PREFIX + '/') || path === ADMIN_PREFIX || path.startsWith('/api/admin/') || path.startsWith('/_next/') || path.startsWith('/img/') || path.startsWith('/wp-content/') || path === '/favicon.ico';
    if (!ok && !path.startsWith('/api/mcp/')) return hidden(new NextResponse('Not found', { status: 404 }));
    // AI agents (MCP): their own key and network list (MCP_ALLOWED_IPS, checked in lib/mcp/handler.ts), not the dashboard's
    if (path.startsWith('/api/mcp/')) { const r = NextResponse.next(); r.headers.set('Cache-Control', 'no-store'); return hidden(r); }
    // optional network allow-list, e.g. ADMIN_ALLOWED_IPS="203.0.113.4,198.51.100.0" (exact IPs, as seen by nginx)
    const allow = (process.env.ADMIN_ALLOWED_IPS || '').split(',').map((x) => x.trim()).filter(Boolean);
    const ip = req.headers.get('x-real-ip') || '';   // set by nginx / Vercel; X-Forwarded-For is client-controlled
    if (allow.length && !allow.includes(ip)) return hidden(new NextResponse('Forbidden', { status: 403 }));
    // strict CSP with a per-request nonce: no inline or third-party script can run in the dashboard
    const nonce = btoa(crypto.randomUUID());
    const dev = process.env.NODE_ENV !== 'production';
    const csp = [
      "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob:${process.env.MEDIA_FALLBACK_ORIGIN ? ' ' + process.env.MEDIA_FALLBACK_ORIGIN : ''}`, "font-src 'self'", `connect-src 'self'${dev ? ' ws:' : ''}`, "frame-ancestors 'none'", "base-uri 'none'",
      "form-action 'self'", "object-src 'none'", ...(dev ? [] : ['upgrade-insecure-requests']),
    ].join('; ');
    const reqHeaders = new Headers(req.headers);
    reqHeaders.set('x-nonce', nonce);
    reqHeaders.set('content-security-policy', csp);
    reqHeaders.set('x-admin-path', path);
    const res = NextResponse.next({ request: { headers: reqHeaders } });
    res.headers.set('Content-Security-Policy', csp);
    hidden(res);
    res.headers.set('X-Frame-Options', 'DENY');
    res.headers.set('Cache-Control', 'no-store');
    return res;
  }
  // server actions exist only in the admin; a request invoking one on the public host goes nowhere (an action ID
  // can be posted to any path, so the path check below alone wouldn't stop it)
  if (req.headers.has('next-action')) return new NextResponse('Not found', { status: 404 });
  if (path === ADMIN_PREFIX || path.startsWith(ADMIN_PREFIX + '/') || path.startsWith('/api/admin/') || path.startsWith('/api/mcp') || path.startsWith('/oauth/') || path.startsWith('/.well-known/oauth') || path.startsWith('/.well-known/openid')) {
    return NextResponse.rewrite(new URL('/_not-found', url), { status: 404 });
  }

  /* 2. WordPress leftovers */
  if (path === '/' && url.searchParams.has('s')) {
    const q = url.searchParams.get('s') || '';
    return NextResponse.redirect(new URL(`${enc(BLOG)}${q ? `?q=${encodeURIComponent(q)}` : ''}`, url), 301);
  }
  if (path === '/' && url.searchParams.has('p')) {
    const slug = await slugForWpId(Number(url.searchParams.get('p'))).catch(() => undefined);
    if (slug) return NextResponse.redirect(new URL(enc(`/${slug}/`), url), 301);
  }
  if (/^\/(tag|category|author)\/[^/]+\/(page\/\d+\/?)?$/.test(path) || /^\/(tag|category|author)\/[^/]+$/.test(path)) {
    return NextResponse.redirect(new URL(enc(BLOG), url), 301);
  }
  if (/^\/(wp-admin|wp-includes)(\/|$)|^\/(wp-login|xmlrpc|wp-cron|wp-signup|wp-config)\.php|\.php$/.test(path)) {
    return new NextResponse('Gone', { status: 410, headers: { 'X-Robots-Tag': 'noindex' } });
  }
  // WordPress attachment and feed variants of a post: /<slug>/feed/, /<slug>/amp/, /<slug>/embed/
  const variant = /^(\/[^/]+\/)(feed|amp|embed)\/?$/.exec(path);
  if (variant && variant[1] !== '/feed/') return NextResponse.redirect(new URL(enc(variant[1]), url), 301);

  /* 3. campaign pages (raw HTML documents, lib/landing.ts); the internal route itself has no public address */
  if (path.startsWith('/landing-page/')) return NextResponse.rewrite(new URL('/_not-found', url), { status: 404 });
  const landing = await landingAt(path).catch(() => undefined);
  if (landing) return landingHeaders(NextResponse.rewrite(new URL(`/landing-page/${landing}/`, url)));
  if (path.startsWith('/landing-preview/')) return landingHeaders(NextResponse.next());

  /* 4. managed redirects */
  const key = path.endsWith('/') || path.includes('.') ? path : path + '/';
  const r = (await redirectMap().catch(() => null))?.get(key);
  if (r) {
    countHit(key);
    if (r.code === 410) return new NextResponse('Gone', { status: 410 });
    const to = /^https?:\/\//.test(r.to) ? r.to : new URL(enc(r.to), url).toString();
    return NextResponse.redirect(to, r.code as 301 | 302 | 307 | 308);
  }
  return NextResponse.next();
}

export const config = {
  runtime: 'nodejs',
  matcher: ['/((?!_next/static|_next/image|img/|assets/|wp-content/uploads/|favicon.ico).*)'],
};
