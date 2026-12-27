/**
 * End-to-end: campaign pages (صفحات الحملات), made in the dashboard and checked on the public site.
 *   npm run admin:create -- landadmin "E2E" admin  &&  npm run admin:create -- landeditor "E2E" editor
 *   ADMIN_USER=landadmin ADMIN_PASS='…' EDITOR_USER=landeditor EDITOR_PASS='…' node tests/admin-landing.e2e.mjs
 * Needs a running server on localhost:3000 with data imported. No request reaches the ad platforms (blocked here).
 */
import { createRequire } from 'node:module';
import { authenticator } from 'otplib';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ADMIN = 'http://admin.localhost:3000', PUBLIC = 'http://localhost:3000';
const ok = (c, m) => { if (!c) { console.error('✖ ' + m); process.exitCode = 1; } else console.log('✓ ' + m); };
const get = (p) => fetch(PUBLIC + p, { redirect: 'manual' });

const b = await chromium.launch();
async function signIn(user, pass) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } }), p = await ctx.newPage();
  p.on('dialog', (d) => d.accept());
  await p.goto(`${ADMIN}/admin/login/`); await p.fill('#u', user); await p.fill('#p', pass); await p.click('button[type=submit]');
  await p.waitForURL(/setup-2fa/);
  await p.fill('#c', authenticator.generate((await p.textContent('.secret')).replace(/\s/g, ''))); await p.click('button[type=submit]');
  await p.waitForSelector('.codes'); await p.click('text=متابعة إلى لوحة التحكم'); await p.waitForURL(/account/);
  const nw = 'Bayyen#Strong-Pass-2026';
  await p.fill('#cur', pass); await p.fill('#nw', nw); await p.fill('#cf', nw); await p.click('form:has(#nw) button[type=submit]'); await p.waitForSelector('.msg.ok');
  return p;
}
const save = async (p, kind) => {
  const done = p.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/admin/landing/'));
  await p.click('.pside button[type=submit]'); await (await done).finished();
  await p.waitForSelector('.pside button[type=submit]:enabled'); await p.waitForSelector(`.pform .msg.${kind}`);
  return p.textContent(`.pform .msg.${kind}`);
};

/* roles */
const ed = await signIn(process.env.EDITOR_USER, process.env.EDITOR_PASS);
await ed.goto(`${ADMIN}/admin/landing/`); ok(ed.url().includes('denied') && !(await ed.$('a[href="/admin/landing/"]')), 'editors cannot open campaign pages');

/* create */
const p = await signIn(process.env.ADMIN_USER, process.env.ADMIN_PASS);
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
const slug = `offer-${Date.now() % 1e6}`;
await p.goto(`${ADMIN}/admin/landing/new/`);
await p.fill('#t', 'عرض "الصيف" $& <b>'); await p.fill('#sl', 'about-us'); await p.fill('#h', `<h1 id="hi">عرض</h1><script>window.ran=1</script><a id="wa" href="https://wa.me/1">واتساب</a>`);
ok(/محجوز/.test(await save(p, 'err')) && (await p.inputValue('#h')).includes('window.ran'), 'a site address is refused, and the typed code is kept');
await p.fill('#sl', slug); await p.fill('#t_gtm', `GTM-X');alert(1)//`);
ok(/Google Tag Manager/.test(await save(p, 'err')), 'an invalid tracking id is refused');
await p.fill('#t_gtm', 'GTM-ABC1234'); await p.fill('#t_meta', '123456789012345'); await p.fill('#t_tiktok', 'C4ABCDEFGHIJKLMNOPQR'); await p.fill('#t_snapchat', '01234567-89ab-cdef-0123-456789abcdef');
await p.fill('#t_ga4', 'G-ABCDEF1234'); await p.fill('#t_gads', 'AW-123456789'); await p.fill('#t_x', 'o1abc'); await p.fill('#t_linkedin', '1234567');
await p.fill('#hc', '<style>h1{color:rgb(1,2,3)}</style>'); await p.fill('#bc', '<script>window.late=!!document.getElementById("hi")</script>');
await p.click('.pside button[type=submit]'); await p.waitForURL(/landing\/\d+\/$/);
ok((await get(`/${slug}/`)).status === 404, 'a draft is not public');
const preview = await p.getAttribute('a:has-text("معاينة")', 'href');
const pre = await fetch(preview); ok(pre.status === 200 && /noindex/.test(pre.headers.get('x-robots-tag')), 'signed preview shows the draft');
ok((await fetch(preview.replace(/t=.*/, 't=9999999999.bad'))).status === 404, 'a forged preview link is refused');

/* publish */
await p.selectOption('#ps', 'published'); await save(p, 'ok');
const r = await get(`/${slug}/?utm_source=snap`), h = await r.text();
ok(r.status === 200 && r.headers.get('content-type').startsWith('text/html'), 'published at its address');
ok((await get(`/${slug}?utm_source=snap`)).headers.get('location')?.endsWith(`/${slug}/?utm_source=snap`), 'the address without the last / keeps its UTM');
ok(/noindex/.test(r.headers.get('x-robots-tag')), 'hidden from search engines by default');
ok(r.headers.get('cross-origin-opener-policy') === 'unsafe-none' && r.headers.get('content-security-policy') === "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self' https:; upgrade-insecure-requests", `its own headers replace the site's (${r.headers.get('cross-origin-opener-policy')})`);
ok(h.startsWith('<!DOCTYPE html>') && h.includes('<title>عرض &quot;الصيف&quot; $&amp;') && !h.includes('/assets/css/main.css'), 'stand-alone document, title escaped, without the site design');
ok(h.indexOf('GTM-ABC1234') < h.indexOf('</head>') && h.indexOf('ns.html?id=GTM-ABC1234') > h.indexOf('<body>'), 'GTM in head and body');
const id = p.url().match(/(\d+)\/$/)[1];
ok((await get(`/landing-page/${id}/`)).status === 404, 'the internal address is closed');
ok((await get('/about-us/')).headers.get('cross-origin-opener-policy') === 'same-origin', 'other pages keep the site headers');

/* in a browser: every snippet runs and asks for its own library */
const ctx = await b.newContext({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0 Safari/537.36' }), v = await ctx.newPage();
const asked = [], sent = [], bad = []; v.on('pageerror', (e) => bad.push(e.message));
await v.route((u) => u.hostname !== 'localhost', (x) => { asked.push(x.request().url()); return x.abort(); });
v.on('request', (q) => q.url().includes('/api/collect/') && sent.push(q.postData() || ''));
await v.goto(`${PUBLIC}/${slug}/?utm_source=snap&utm_campaign=summer`); await v.waitForTimeout(500);
for (const x of ['gtm.js?id=GTM-ABC1234', 'gtag/js?id=G-ABCDEF1234', 'fbevents.js', 'events.js?sdkid=C4ABCDEFGHIJKLMNOPQR', 'scevent.min.js', 'uwt.js', 'insight.min.js']) ok(asked.some((u) => u.includes(x)), `loads ${x}`);
ok(!bad.length, `no script errors ${bad.join(' | ')}`);
ok(await v.evaluate(() => window.ran === 1 && window.late === true && getComputedStyle(document.querySelector('h1')).color === 'rgb(1, 2, 3)'), 'own script, head code and end-of-body code work');
await v.evaluate(() => { const a = document.getElementById('wa'); a.addEventListener('click', (e) => e.preventDefault()); a.click(); }); await v.waitForTimeout(200);
ok(sent.some((x) => x.includes('pageview') && x.includes('"uc":"summer"')) && sent.some((x) => x.includes('whatsapp|')), 'visit (with UTM) and WhatsApp click reach our analytics');

/* a full document from a file; new address */
const file = join(tmpdir(), 'bynh-landing.html');
writeFileSync(file, '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Own title</title></head><body class="x"><header>Hi</header><p>full</p></body></html>');
await p.setInputFiles('input[type=file]', file); await p.waitForFunction(() => document.querySelector('#h').value.includes('Own title'));
await p.fill('#sl', `${slug}-b`); await p.check('[name=indexable]'); await save(p, 'ok');
const r2 = await get(`/${slug}-b/`), h2 = await r2.text();
ok(h2.match(/<title/g).length === 1 && h2.match(/<html/g).length === 1 && h2.match(/charset/gi).length === 1 && h2.includes('GTM-ABC1234') && h2.includes('class="x"'), 'full document kept, tracking added');
ok(!r2.headers.get('x-robots-tag'), 'indexable when chosen');
const old = await get(`/${slug}/`); ok(old.status === 301 && old.headers.get('location').endsWith(`/${slug}-b/`), 'old address 301 → new address');
await p.fill('#sl', slug); await save(p, 'ok'); ok((await get(`/${slug}/`)).status === 200, 'can move back to its old address');

/* clashes, delete */
await p.goto(`${ADMIN}/admin/redirects/`); await p.fill('#f', `/${slug}/`); await p.fill('#t', '/'); await p.click('section.card button[type=submit]'); await p.waitForSelector('.msg.err'); ok(true, 'a redirect cannot hide a published campaign page');
await p.goto(`${ADMIN}/admin/posts/new/`); await p.fill('#t', 'تعارض'); await p.fill('#sl', slug); await p.click('.pside button[type=submit]'); await p.waitForSelector('.msg.err'); ok(true, 'an article cannot take its address');
await p.goto(`${ADMIN}/admin/landing/`); ok((await p.textContent('.tbl')).includes(slug), 'listed in the dashboard');
if (process.env.SHOTS) { await p.goto(`${ADMIN}/admin/landing/${id}/`); await p.screenshot({ path: `${process.env.SHOTS}/landing.png`, fullPage: true }); }
await p.goto(`${ADMIN}/admin/landing/${id}/`); await p.selectOption('#ps', 'draft'); await save(p, 'ok'); ok((await get(`/${slug}/`)).status === 404, 'unpublished → gone');
await p.click('text=حذف الصفحة نهائياً'); await p.waitForURL(/\/admin\/landing\/$/); ok(!(await p.textContent('.tbl')).includes(slug), 'deleted');
ok(!errors.length, `no page errors ${errors.join(' | ')}`);
await b.close();
