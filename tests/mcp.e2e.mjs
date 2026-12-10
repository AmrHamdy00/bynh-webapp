/**
 * End-to-end: the MCP server for AI agents, through the official MCP client (what Claude uses), then the approval flow
 * in the dashboard and the result on the public site.
 *   npm run mcp:key -- "e2e read" read 1  &&  npm run mcp:key -- "e2e suggest" suggest 1
 *   npm run admin:create -- e2eadmin "E2E" admin
 *   MCP_READ_KEY=… MCP_SUGGEST_KEY=… ADMIN_USER=e2eadmin ADMIN_PASS='<temporary password>' node tests/mcp.e2e.mjs
 * Needs a running server (npm start) on localhost:3000 with data imported.
 */
import { createRequire } from 'node:module';
import { authenticator } from 'otplib';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const sharp = require('sharp');

const ADMIN = 'http://admin.localhost:3000', PUBLIC = 'http://localhost:3000';
const READ = process.env.MCP_READ_KEY, SUGGEST = process.env.MCP_SUGGEST_KEY;
const ok = (c, m) => { if (!c) { console.error('✖ ' + m); process.exitCode = 1; } else console.log('✓ ' + m); };
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
// local runs: "admin.localhost" must resolve to this machine
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) });
const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } } };

async function connect(key, inPath = false) {
  const c = new Client({ name: 'bynh-e2e', version: '1.0.0' });
  const url = new URL(inPath ? `${ADMIN}/api/mcp/${key}/` : `${ADMIN}/api/mcp/`);
  await c.connect(new StreamableHTTPClientTransport(url, inPath ? {} : { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
  return c;
}
const call = async (c, name, args = {}) => {
  const r = await c.callTool({ name, arguments: args });
  const text = r.content?.[0]?.text || '';
  let data = null; try { data = JSON.parse(text); } catch {}
  return { error: !!r.isError, text, data };
};

/* access control */
ok((await post(`${ADMIN}/api/mcp/`, init)).status === 401, 'no key → 401');
ok((await post(`${ADMIN}/api/mcp/`, init, { Authorization: 'Bearer bynh_mcp_wrong' })).status === 401, 'wrong key → 401');
ok((await fetch(`${ADMIN}/api/mcp/`, { headers: { Authorization: `Bearer ${READ}` } })).status === 405, 'GET → 405 (stateless server)');
ok((await post(`${PUBLIC}/api/mcp/`, init, { Authorization: `Bearer ${READ}` })).status === 404, 'not reachable on the public site');
const adm = await post(`${ADMIN}/api/mcp/`, init, { Authorization: `Bearer ${READ}` });
ok(/noindex/.test(adm.headers.get('x-robots-tag') || '') && adm.headers.get('cache-control') === 'no-store', 'answers are noindex + no-store');

/* read key */
const r = await connect(READ);
const tools = (await r.listTools()).tools.map((t) => t.name);
ok(tools.length === 22, `22 tools listed (${tools.join(', ')})`);
ok((await r.listPrompts()).prompts.length === 3, '3 ready-made prompts');
const guide = await r.readResource({ uri: 'bynh://guidelines' });
ok(/SEO guidelines/.test(guide.contents[0].text), 'guidelines resource readable');

const ov = await call(r, 'site_overview');
ok(ov.data?.articles?.published > 400, `site_overview: ${ov.data?.articles?.published} published articles`);
const la = await call(r, 'list_articles', { filter: 'missing_description', limit: 5 });
ok(Array.isArray(la.data?.articles), `list_articles missing_description: ${la.data?.total} found`);
const any = (await call(r, 'list_articles', { sort: 'newest', limit: 3 })).data.articles[0];
const ga = await call(r, 'get_article', { slug: any.slug, include_text: true });
ok(ga.data?.seo?.title && Array.isArray(ga.data?.issues) && ga.data.text?.length > 200, `get_article: "${any.slug}" with ${ga.data?.issues?.length} issues`);
const gaUrl = await call(r, 'get_article', { slug: `https://bynh.sa/${encodeURIComponent(any.slug)}/` });
ok(gaUrl.data?.slug === any.slug, 'get_article accepts a full encoded URL');
const au = await call(r, 'audit_site', { top: 5 });
ok(au.data?.fixFirst?.length === 5 && au.data.issues, `audit_site: ${Object.keys(au.data?.issues || {}).length} issue types`);
const pg = await call(r, 'get_page_seo');
ok(pg.data?.length >= 10 && pg.data.some((x) => x.path === '/about-us/'), `get_page_seo: ${pg.data?.length} pages`);
const st = await call(r, 'search_article_text', { phrase: 'محامي', limit: 3 });
ok(st.data?.length === 3 && st.data[0].excerpt, 'search_article_text finds articles with excerpts');
ok((await call(r, 'check_url', { path: '/' })).data?.is === 'page', 'check_url: home is a page');
ok((await call(r, 'check_url', { path: `/${any.slug}/` })).data?.live === true, 'check_url: live article');
ok(/404/.test((await call(r, 'check_url', { path: '/no-such-page-e2e/' })).data?.is), 'check_url: unknown address is a 404');
const tr = await call(r, 'check_url', { path: '/training/' });
ok(tr.data?.redirects?.length >= 1, `check_url: /training/ redirects (${tr.data?.redirects?.[0]})`);
ok(Array.isArray((await call(r, 'list_redirects', { limit: 5 })).data), 'list_redirects');
ok(Array.isArray((await call(r, 'broken_links', { period: '30' })).data?.notFound), 'broken_links');
ok((await call(r, 'traffic', { period: '30' })).data?.now, 'traffic (site)');
ok((await call(r, 'traffic', { period: '7', path: `/${any.slug}/` })).data?.daily?.length === 7, 'traffic (one page, 7 days)');
const ro = await call(r, 'suggest_article_seo', { slug: any.slug, meta_description: 'و'.repeat(80), reason: 'e2e read-only check' });
ok(ro.error && /read-only/.test(ro.text), 'read key cannot suggest');

/* suggest key (in the address, like a claude.ai connector) */
const sg = await connect(SUGGEST, true);
const newDesc = `وصف اختباري للمقال ${Date.now() % 100000}: تعرّف على الإجراءات والشروط خطوة بخطوة، واستشر محامياً مرخصاً عبر تطبيق بيّنه.`;
const s1 = await call(sg, 'suggest_article_seo', { slug: any.slug, meta_description: newDesc, reason: 'الوصف الحالي مقتطع ولا يجيب عن سؤال الباحث.' });
ok(s1.data?.queued && s1.data.suggestionId, `suggest_article_seo queued (#${s1.data?.suggestionId})`);
const s2 = await call(sg, 'suggest_redirect', { from: `/${any.slug}/`, to: '/', reason: 'should be refused: live article' });
ok(s2.error && /live/.test(s2.text), 'cannot redirect away from a live article');
const s3 = await call(sg, 'suggest_redirect', { from: '/e2e-broken-link/', to: '/no-such-target/', reason: 'should be refused: target missing' });
ok(s3.error && /not a live/.test(s3.text), 'cannot redirect to a page that does not exist');
const s4 = await call(sg, 'suggest_redirect', { from: '/e2e-broken-link/', to: `/${any.slug}/`, reason: 'رابط قديم مكسور يصله زوار من مواقع أخرى.' });
ok(s4.data?.queued, 'suggest_redirect queued');
const s5 = await call(sg, 'suggest_page_seo', { path: '/nowhere/', seo_title: 'عنوان اختبار طويل بما يكفي', reason: 'should be refused: unknown page' });
ok(s5.error, 'unknown page refused');
const pend = await call(sg, 'list_suggestions', { status: 'pending' });
ok(pend.data?.some((x) => x.id === s1.data.suggestionId), 'list_suggestions shows the pending ones');
ok(!(await (await fetch(PUBLIC + enc(`/${any.slug}/`))).text()).includes(newDesc), 'nothing changed on the site before approval');

/* approval in the dashboard */
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
const NEWPASS = 'Bayyen#Strong-Pass-2026';
await p.goto(`${ADMIN}/admin/login/`);
await p.fill('#u', process.env.ADMIN_USER); await p.fill('#p', process.env.ADMIN_PASS); await p.click('button[type=submit]');
await p.waitForURL(/setup-2fa/);
const secret = (await p.textContent('.secret')).replace(/\s/g, '');
await p.fill('#c', authenticator.generate(secret)); await p.click('button[type=submit]');
await p.waitForSelector('.codes'); await p.click('text=متابعة إلى لوحة التحكم'); await p.waitForURL(/account/);
await p.fill('#cur', process.env.ADMIN_PASS); await p.fill('#nw', NEWPASS); await p.fill('#cf', NEWPASS); await p.click('form:has(#nw) button[type=submit]');
await p.waitForSelector('.msg.ok');

await p.goto(`${ADMIN}/admin/ai/`);
ok(await p.isVisible('text=e2e suggest') || await p.isVisible('text=test suggest') || (await p.$$('.tbl tbody tr')).length > 0, 'keys page lists the keys');
await p.fill('#kn', 'e2e dashboard key'); await p.selectOption('#ks', 'read'); await p.click('form:has(#kn) button[type=submit]');
await p.waitForFunction(() => [...document.querySelectorAll('input[readonly]')].some((i) => i.value.startsWith('bynh_mcp_')), null, { timeout: 10000 }).catch(() => {});
const shown = await p.evaluate(() => [...document.querySelectorAll('input[readonly]')].map((i) => i.value).find((v) => v.startsWith('bynh_mcp_')) || '');
ok(/^bynh_mcp_/.test(shown), 'dashboard creates a key and shows it once');
const viaDash = await post(`${ADMIN}/api/mcp/`, init, { Authorization: `Bearer ${shown}` });
ok(viaDash.status === 200, 'the dashboard-made key works');
await p.goto(`${ADMIN}/admin/ai/`);
await p.locator('tr', { hasText: 'e2e dashboard key' }).locator('button:has-text("إلغاء")').click();
await p.waitForTimeout(800);
ok((await post(`${ADMIN}/api/mcp/`, init, { Authorization: `Bearer ${shown}` })).status === 401, 'a revoked key stops working at once');

await p.goto(`${ADMIN}/admin/suggestions/`);
const card = p.locator('section.card', { hasText: newDesc.slice(0, 30) });
ok(await card.count() === 1, 'suggestion shown with current vs proposed');
const openHref = await card.locator('a[target=_blank]').first().getAttribute('href');
ok(openHref?.startsWith(`${PUBLIC}/`) && (await fetch(openHref)).status === 200, `the suggestion's article link opens on the public site (${openHref?.slice(0, 40)}…)`);
await card.locator('button:has-text("موافقة")').click();
await p.waitForURL(/done=approved/); await p.waitForSelector('.msg.ok');
await new Promise((res) => setTimeout(res, 800));
const html = await (await fetch(PUBLIC + enc(`/${any.slug}/`))).text();
ok(html.includes(`<meta name="description" content="${newDesc}"/>`), 'approved description is live on the article');
ok(html.includes(`<meta property="og:description" content="${newDesc}"/>`), 'its Open Graph copy followed');
const redir = p.locator('section.card', { hasText: '/e2e-broken-link/' });
await redir.locator('button:has-text("رفض")').click();
await p.waitForURL(/done=rejected/); await p.waitForSelector('.msg.ok');
ok((await fetch(PUBLIC + '/e2e-broken-link/', { redirect: 'manual' })).status === 404, 'rejected redirect was not created');
const hist = await call(sg, 'list_suggestions', { status: 'all', limit: 10 });
ok(hist.data?.find((x) => x.id === s1.data.suggestionId)?.status === 'approved' && hist.data.find((x) => x.id === s4.data.suggestionId)?.status === 'rejected',
  'agents see what happened to their suggestions');

/* ---------------------------------------------------------------- articles: create, update, trash, terms, images */
const approve = async (text, button = 'موافقة') => {
  await p.goto(`${ADMIN}/admin/suggestions/`);
  const c = p.locator('section.card', { hasText: text }).first();
  if (!(await c.count())) return false;
  await c.locator(`button:has-text("${button}")`).first().click();
  await p.waitForURL(/done=/); await new Promise((res) => setTimeout(res, 700));
  return true;
};
let TAG0 = '';
const list_tag_name = () => TAG0;
const status = async (path) => (await fetch(PUBLIC + enc(path), { redirect: 'manual' })).status;
ok((await call(r, 'upload_image', { image_base64: 'aGVsbG8=', alt: 'صورة' })).error, 'read key cannot upload images');
const lt = await call(r, 'list_terms');
TAG0 = lt.data?.tags?.[0]?.name || '';
ok(lt.data?.tags?.length > 0, 'list_terms lists tags and categories');
ok(Array.isArray((await call(r, 'list_media', { limit: 3 })).data), 'list_media');
const drafts = await call(r, 'list_articles', { status: 'all', limit: 3 });
ok(drafts.data?.articles?.[0]?.status, 'list_articles can include drafts');
ok(typeof (await call(r, 'get_article', { slug: any.slug, include_html: true })).data?.html === 'string', 'get_article include_html returns the body');

const png = (w, h, c) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).png().toBuffer();
const up = await call(sg, 'upload_image', { image_base64: (await png(800, 450, '#083A51')).toString('base64'), filename: 'e2e-cover.png', alt: 'غلاف اختباري' });
ok(/^mcp-image:\d+$/.test(up.data?.ref || ''), `upload_image → ${up.data?.ref}`);
ok((await call(sg, 'upload_image', { image_base64: Buffer.from('not an image').toString('base64'), alt: 'ليست صورة' })).error, 'a file that is not an image is refused');
ok((await call(sg, 'upload_image', { image_url: 'https://127.0.0.1/x.png', alt: 'عنوان داخلي' })).error, 'image URLs on private addresses are refused');
const inline = 'data:image/png;base64,' + (await png(300, 200, '#1565C0')).toString('base64');
const T = `مقال اختباري من الذكاء الاصطناعي ${Date.now() % 100000}`;
const SLUG = `مقال-اختباري-ذكاء-${Date.now() % 100000}`;
const body = `<p>مقدمة المقال الاختباري: يشرح هذا المقال الخطوات الأساسية لطلب استشارة قانونية في السعودية بطريقة مبسطة وواضحة للقارئ.</p>
<h2>الخطوات</h2><p>الخطوة الأولى أن تحدد موضوع استشارتك بدقة، ثم تختار التخصص المناسب، ثم تتواصل مع محامٍ مرخص من وزارة العدل.</p>
<p><img src="${up.data.ref}" alt="صورة توضيحية"></p><p><img src="${inline}" alt="صورة مضمّنة"></p>
<script>alert(1)</script><p onclick="x()">فقرة بنص كافٍ لاختبار التنظيف من الشيفرات الضارة قبل الحفظ.</p>
<h2>الأسئلة الشائعة</h2><p>هل الاستشارة سرية؟ نعم، تتم بين العميل والمحامي فقط.</p>`;
const short = await call(sg, 'suggest_article_create', { title: T, content_html: '<p>' + 'ق'.repeat(250) + '</p>'.replace('ق', ''), slug: any.slug, reason: 'should be refused: slug used' });
ok(short.error && /already used/.test(short.text), 'a new article cannot take an existing address');
const badRef = await call(sg, 'suggest_article_create', { title: T, slug: SLUG + '-x', content_html: body.replace(up.data.ref, 'mcp-image:999999'), reason: 'should be refused: unknown image' });
ok(badRef.error && /Unknown image/.test(badRef.text), 'unknown image references are refused');
const cr = await call(sg, 'suggest_article_create', { title: T, slug: SLUG, content_html: body, seo_title: `${T} | بينه`, meta_description: 'وصف اختباري للمقال الجديد يشرح خطوات طلب الاستشارة القانونية في السعودية بشكل مبسط عبر تطبيق بيّنه.',
  tags: [list_tag_name(), 'وسم اختباري جديد'], cover_image: up.data.ref, reason: 'موضوع يبحث عنه الناس ولا يوجد له مقال في المدونة.' });
ok(cr.data?.queued, `suggest_article_create queued (#${cr.data?.suggestionId})`);
ok(await status(`/${SLUG}/`) === 404, 'the new article is not on the site before approval');

await p.goto(`${ADMIN}/admin/suggestions/`);
const cc = p.locator('section.card', { hasText: T }).first();
ok(await cc.locator('button:has-text("موافقة ونشر")').count() === 1 && await cc.locator('button:has-text("موافقة كمسودة")').count() === 1, 'new article: publish or save as draft');
const reviewSrc = await cc.locator('.ai-cover').getAttribute('src');
ok((await p.request.get(ADMIN + reviewSrc)).status() === 200, 'editors see the uploaded image before approval');
ok((await fetch(ADMIN + reviewSrc)).status === 404, 'the uploaded image is private before approval');
ok(await approve(T, 'موافقة ونشر'), 'approved and published');
const live = await (await fetch(PUBLIC + enc(`/${SLUG}/`))).text();
ok(live.includes(T) && /<h2[^>]*>الخطوات<\/h2>/.test(live), 'the new article is live');
ok(!live.includes('alert(1)') && !/onclick=/.test(live), 'its HTML was sanitized');
const imgs = [...live.matchAll(/src="(\/wp-content\/uploads\/[^"]+)"/g)].map((m) => m[1]);
ok(imgs.length >= 2 && !live.includes('/admin/ai-image/') && !live.includes('mcp-image:'), `its images are in the media library (${imgs.length})`);
ok(/og:image" content="[^"]*e2e-cover/.test(live), 'the cover is the og:image');
ok(live.includes('وسم اختباري جديد'), 'tags attached (a new one created)');

const u1 = await call(sg, 'suggest_article_update', { slug: SLUG, new_slug: SLUG + '-محدث', title: T + ' (محدث)',
  content_html: body.replace(inline, '').replace('<h2>الأسئلة الشائعة</h2>', '<p>فقرة جديدة أضافها المساعد تشرح مدة الاستشارة وطريقة الدفع داخل التطبيق.</p><h2>الأسئلة الشائعة</h2>').replace('mcp-image:', 'mcp-image:'),
  reason: 'إضافة معلومة مفيدة وتحسين العنوان.' });
ok(u1.data?.queued, 'suggest_article_update queued');
const nochange = await call(sg, 'suggest_article_update', { slug: SLUG, title: T, reason: 'nothing to change here' });
ok(nochange.error && /Nothing to change/.test(nochange.text), 'an update that changes nothing is refused');
await p.goto(`${ADMIN}/admin/suggestions/`);
ok(await p.locator('section.card', { hasText: T + ' (محدث)' }).locator('.ai-diff .add').count() >= 1, 'the editor sees the text changes');
ok(await approve(T + ' (محدث)'), 'update approved');
ok(await status(`/${SLUG}/`) === 301, 'old address 301s to the new one');
ok((await (await fetch(PUBLIC + enc(`/${SLUG}-محدث/`))).text()).includes('فقرة جديدة أضافها المساعد'), 'updated text live at the new address');

const NEW = `/${SLUG}-محدث/`;
const a1 = await call(sg, 'suggest_article_update', { slug: NEW, meta_description: 'وصف أول مقترح عبر التعديل الشامل للمقال، يجب أن يُعلَّم قديماً لأن الوصف تغيّر قبل الموافقة عليه.', reason: 'اختبار تعارض تعديلين على الحقل نفسه' });
const a2 = await call(sg, 'suggest_article_seo', { slug: NEW, meta_description: 'وصف ثانٍ مقترح عبر أداة السيو، تتم الموافقة عليه أولاً فيتغير الوصف الحالي للمقال قبل الأول.', reason: 'اختبار تعارض تعديلين على الحقل نفسه' });
ok(a1.data?.queued && a2.data?.queued, 'two suggestions on the same field');
await approve('وصف ثانٍ مقترح');
await p.goto(`${ADMIN}/admin/suggestions/`);
await p.locator('section.card', { hasText: 'وصف أول مقترح' }).locator('button:has-text("موافقة")').click();
ok(await p.locator('.msg.err', { hasText: 'تغيّر المقال' }).waitFor({ timeout: 8000 }).then(() => true, () => false), 'a suggestion overtaken by another change is marked outdated, not applied');

const tg = await call(sg, 'suggest_term', { type: 'tag', name: `وسم المساعد ${Date.now() % 1000}`, description: 'وصف الوسم', reason: 'تجميع المقالات المتشابهة' });
ok(tg.data?.queued, 'suggest_term queued');
ok(await approve('وسم المساعد'), 'term approved');
ok((await call(r, 'list_terms')).data.tags.some((t) => t.name.startsWith('وسم المساعد')), 'new tag exists');

const tr2 = await call(sg, 'suggest_article_trash', { slug: NEW, redirect_to: `/${any.slug}/`, reason: 'مقال اختباري مكرر.' });
ok(tr2.data?.queued, 'suggest_article_trash queued');
ok(await approve('مقال اختباري مكرر'), 'trash approved');
const loc = (await fetch(PUBLIC + enc(NEW), { redirect: 'manual' })).headers.get('location') || '';
ok(decodeURIComponent(loc).includes(any.slug), 'trashed article 301s to the chosen article');

const rr = await call(sg, 'suggest_redirect_remove', { from: NEW, reason: 'إزالة التحويل الاختباري.' });
ok(rr.data?.queued, 'suggest_redirect_remove queued');
ok(await approve('إزالة التحويل الاختباري'), 'redirect removal approved');
ok(await status(NEW) === 404, 'redirect removed');

const D = `مسودة اختبارية ${Date.now() % 100000}`;
await call(sg, 'suggest_article_create', { title: D, slug: `مسودة-اختبار-${Date.now() % 100000}`, content_html: body.replace(up.data.ref, '').replace(inline, ''), reason: 'اختبار الحفظ كمسودة بدل النشر' });
ok(await approve(D, 'موافقة كمسودة'), 'approved as a draft');
ok((await call(r, 'list_articles', { status: 'draft', search: 'مسودة اختبارية' })).data?.total >= 1, 'draft saved, not published');
await b.close();
await r.close(); await sg.close();
