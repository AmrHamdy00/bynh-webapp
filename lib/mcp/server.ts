import 'server-only';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { and, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { SITE_URL, encPath } from '@/lib/content';
import { PAGES } from '@/lib/seo';
import { parseRange, summary, breakdown, notFound, pathDaily } from '@/lib/analytics';
import { checkArticle, effectiveTitle, effectiveDescription, LIMITS } from './seo-check';
import { suggestPostSeo, suggestPageSeo, suggestRedirect, suggestRedirectRemove, suggestArticleCreate, suggestArticleUpdate, suggestArticleTrash, suggestTerm,
  normPath, pathExists, type ArticleFields } from './suggestions';
import { stageImage, ImageError } from './uploads';
import { redirectMap } from '@/lib/redirects';
import type { McpKey } from './tokens';

/**
 * The bynh.sa MCP server: what an AI agent (Claude, or any MCP client) can see and do.
 * Read tools work with every key. Suggest tools need a "suggest" key and only queue a proposal: SEO of articles and
 * pages, new articles, edits to any part of an article (text, title, address, excerpt, tags, categories, cover, SEO,
 * publish/unpublish), moving an article to trash, tags/categories, redirects (add, change, remove), images for articles.
 * Nothing reaches the site until an editor approves it in the dashboard. No tool can read users, leads or the audit log.
 */
export const GUIDELINES = `# bynh.sa SEO guidelines for AI agents

Site: بيّنه (bynh.sa), a Saudi legal-consultation app. Arabic (Saudi audience), right-to-left. Blog of ~450 legal articles plus
service pages. Every address on the site has ranked for years: addresses never change.

## What you can do
- Read: articles (published and drafts, with their full HTML), pages with their SEO, site-wide audits, tags and categories,
  the media library, redirects, what any address does, broken links (404s), traffic.
- Suggest (with a "suggest" key), each waiting for an editor to approve it in the dashboard:
  - SEO of an article or page (title, description, social title/description, noindex, canonical, focus keyword);
  - a new article (suggest_article_create), with images (upload_image) and a cover;
  - changes to an existing article (suggest_article_update): text, title, address, excerpt, tags, categories, cover,
    SEO, publish or unpublish. Send every change for one article in ONE suggestion: a new one replaces your pending one;
  - moving an article to the trash, with a redirect to the closest live page (suggest_article_trash);
  - new tags/categories, or a better name/description for one (suggest_term);
  - adding, changing or removing a redirect.
- Always give a short reason a busy editor understands (what is wrong, why your version is better).

## Writing and editing articles
- Modern Standard Arabic with a natural Saudi tone, for people looking for legal help in Saudi Arabia. Accurate, calm, useful.
- The article title is the page's h1: the body starts with an introduction, never with an h1. Use h2 for sections and h3 inside them.
- Short paragraphs, lists where they help, a FAQ section (h2 "الأسئلة الشائعة") when searchers ask questions.
- Link 2-5 related bynh.sa articles (search_article_text) with descriptive anchor text; links to bynh.sa use the address only
  (e.g. /استشارة-قانونية-مجانية-في-السعودية/). Outside links only to official sources (e.g. moj.gov.sa, laws.boe.gov.sa).
- End with a soft call to action to consult a licensed lawyer through the بيّنه app.
- Every image needs an alt text describing it in Arabic. Images: upload_image first, then <img src="mcp-image:ID" alt="…">.
- Keep what is good: when updating, change what needs changing and keep the rest of the article as it is (same HTML).
- Addresses of published articles rank on Google: change a slug only for a real reason (a 301 is added automatically).
- Trash only duplicate, outdated or harmful articles, and redirect them to the closest live article, never to the home page
  unless nothing is related.

## Writing SEO titles
- ${LIMITS.titleMin}-60 characters. Main search phrase first, the way Saudis search it (e.g. "استشارة قانونية مجانية", "محامي في الرياض").
- End with " | بينه" (the brand as written in titles on the live site).
- Match the article: never promise what it does not deliver. No clickbait, no all-caps, no emoji.
- One title per page: never reuse another article's title (list_articles with filter duplicate_title shows clashes).

## Writing meta descriptions
- ${LIMITS.descMin}-155 characters, Modern Standard Arabic with a natural Saudi tone.
- Answer the searcher's question in the first sentence, then say what the article or the app offers.
- A soft call to action is fine ("اعرف التفاصيل", "استشر محامياً مرخصاً عبر بيّنه").

## Never
- Invent facts: numbers of lawyers, prices, ratings, laws, articles of law, deadlines, court procedures. Write legal facts only
  when you are sure of them, and name the law (e.g. نظام العمل) rather than quoting article numbers you are not sure of.
- Promise legal outcomes or give legal advice of your own.
- Suggest a redirect away from a live article or page, or a chain of redirects (point straight at the final page).
- Suggest changes to many articles in one go without being asked: start with the highest-traffic or highest-severity ones.
- Copy text from other websites: write in your own words.`;

const json = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 1) }] });
const fail = (msg: string) => ({ content: [{ type: 'text' as const, text: msg }], isError: true });
const url = (path: string) => SITE_URL + encPath(path);
const days = z.enum(['7', '30', '90', '365']).default('30').describe('Period in days');

async function viewsByPath(d: string) {
  const rows = await breakdown(parseRange({ range: d }), 'path', 5000);
  return new Map(rows.map((r) => [r.key, r.views]));
}

async function allArticles(status: 'published' | 'draft' | 'scheduled' | 'all' = 'published') {
  return db.select({ id: s.posts.id, slug: s.posts.slug, title: s.posts.title, excerpt: s.posts.excerpt, content: s.posts.content, seo: s.posts.seo,
    status: s.posts.status, publishedAt: s.posts.publishedAt, modifiedAt: s.posts.modifiedAt })
    .from(s.posts).where(status === 'all' ? ne(s.posts.status, 'trash') : eq(s.posts.status, status)).orderBy(desc(s.posts.modifiedAt));
}

const dupes = (rows: { slug: string; v: string }[]) => {
  const m = new Map<string, string[]>();
  for (const r of rows) m.set(r.v, [...(m.get(r.v) || []), r.slug]);
  return [...m.entries()].filter(([, v]) => v.length > 1).map(([text, slugs]) => ({ text, slugs }));
};

export function buildMcpServer(key: McpKey) {
  const server = new McpServer({ name: 'bynh-seo', version: '1.0.0' }, {
    instructions: `bynh.sa SEO tools. Read the resource bynh://guidelines before suggesting anything. This key: "${key.name}", scope ${key.scope}` +
      (key.scope === 'read' ? ' (read-only: suggest tools will refuse).' : ' (suggestions wait for an editor to approve them).'),
  });
  const RO = { readOnlyHint: true, openWorldHint: false } as const;

  server.registerResource('guidelines', 'bynh://guidelines', { title: 'SEO guidelines for bynh.sa', mimeType: 'text/markdown' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: GUIDELINES }] }));

  /* ---------------------------------------------------------------- read */

  server.registerTool('site_overview', {
    title: 'Site overview', annotations: RO,
    description: 'Start here: number of articles, open suggestions, redirects, and the last 30 days of traffic with the top pages.',
  }, async () => {
    const r = parseRange({ range: '30' });
    const [counts, sugg, redirs, sum, top] = await Promise.all([
      db.select({ status: s.posts.status, n: sql<number>`count(*)::int` }).from(s.posts).groupBy(s.posts.status),
      db.select({ status: s.seoSuggestions.status, n: sql<number>`count(*)::int` }).from(s.seoSuggestions).groupBy(s.seoSuggestions.status),
      db.select({ n: sql<number>`count(*)::int` }).from(s.redirects),
      summary(r), breakdown(r, 'path', 10),
    ]);
    return json({
      site: SITE_URL, key: { name: key.name, scope: key.scope },
      articles: Object.fromEntries(counts.map((c) => [c.status, c.n])), pages: Object.keys(PAGES).length, redirects: redirs[0].n,
      suggestions: Object.fromEntries(sugg.map((c) => [c.status, c.n])),
      last30Days: { visitors: sum.now.visitors, pageviews: sum.now.pageviews, previous30Days: { visitors: sum.before.visitors, pageviews: sum.before.pageviews } },
      topPages: top.map((t) => ({ path: t.key, views: t.views, visitors: t.visitors })),
    });
  });

  server.registerTool('list_articles', {
    title: 'List articles', annotations: RO,
    description: 'Articles (published by default; drafts with status) with their SEO title/description lengths and views. Filter to find work: missing or bad descriptions, long titles, duplicates, noindex. Sort by views to start with what matters.',
    inputSchema: {
      status: z.enum(['published', 'draft', 'scheduled', 'all']).default('published'),
      search: z.string().max(100).optional().describe('Words in the title or address'),
      filter: z.enum(['all', 'missing_description', 'long_title', 'long_description', 'short_description', 'no_seo_title', 'duplicate_title', 'duplicate_description', 'noindex', 'thin', 'few_internal_links'])
        .default('all'),
      sort: z.enum(['views', 'newest', 'oldest', 'least_recently_updated']).default('views'),
      period: days, limit: z.number().int().min(1).max(100).default(25), offset: z.number().int().min(0).default(0),
    },
  }, async ({ status, search, filter, sort, period, limit, offset }) => {
    const [rows, views] = await Promise.all([allArticles(status), viewsByPath(period)]);
    let list = rows.map((p) => {
      const title = effectiveTitle(p.title, p.seo), description = effectiveDescription(p.excerpt, p.seo);
      return { p, title, description, views: views.get(`/${p.slug}/`) || 0 };
    });
    if (search) { const q = search.trim(); list = list.filter((x) => x.p.title.includes(q) || x.p.slug.includes(q.replace(/\s+/g, '-'))); }
    const dt = filter === 'duplicate_title' ? new Set(dupes(list.map((x) => ({ slug: x.p.slug, v: x.title }))).flatMap((d) => d.slugs)) : null;
    const dd = filter === 'duplicate_description' ? new Set(dupes(list.map((x) => ({ slug: x.p.slug, v: x.description }))).flatMap((d) => d.slugs)) : null;
    const heavy = filter === 'thin' || filter === 'few_internal_links';
    list = list.filter((x) => {
      switch (filter) {
        case 'missing_description': return !x.p.seo.description;
        case 'long_title': return x.title.length > LIMITS.titleMax;
        case 'long_description': return x.description.length > LIMITS.descMax;
        case 'short_description': return !!x.p.seo.description && x.description.length < LIMITS.descMin;
        case 'no_seo_title': return !x.p.seo.title;
        case 'duplicate_title': return dt!.has(x.p.slug);
        case 'duplicate_description': return dd!.has(x.p.slug);
        case 'noindex': return /noindex/i.test(x.p.seo.robots || '');
        default: return true;
      }
    });
    if (heavy) list = list.filter((x) => checkArticle(x.p).issues.some((i) => i.code === filter));
    const by = { views: (a: typeof list[0], b: typeof list[0]) => b.views - a.views,
      newest: (a: typeof list[0], b: typeof list[0]) => +b.p.publishedAt! - +a.p.publishedAt!,
      oldest: (a: typeof list[0], b: typeof list[0]) => +a.p.publishedAt! - +b.p.publishedAt!,
      least_recently_updated: (a: typeof list[0], b: typeof list[0]) => +a.p.modifiedAt - +b.p.modifiedAt }[sort];
    list.sort(by);
    return json({
      total: list.length, offset, period: `${period} days`,
      articles: list.slice(offset, offset + limit).map((x) => ({
        slug: x.p.slug, url: url(`/${x.p.slug}/`), status: x.p.status, articleTitle: x.p.title, seoTitle: x.title, seoTitleLength: x.title.length,
        metaDescription: x.description, metaDescriptionLength: x.description.length, hasOwnDescription: !!x.p.seo.description,
        views: x.views, published: x.p.publishedAt?.toISOString().slice(0, 10), updated: x.p.modifiedAt.toISOString().slice(0, 10),
      })),
    });
  });

  server.registerTool('get_article', {
    title: 'Get one article', annotations: RO,
    description: 'Everything about one article (published or draft): SEO as Google sees it, outline (headings), internal links, images, tags, categories, cover, traffic, and an issue list with fixes. include_text adds the text (plain, for reading); include_html adds the exact HTML body (to edit it with suggest_article_update).',
    inputSchema: { slug: z.string().min(1).max(300).describe('Address of the article, e.g. "استشارة-قانونية-مجانية-في-السعودية" or its full URL'),
      include_text: z.boolean().default(false), include_html: z.boolean().default(false), period: days },
  }, async ({ slug: raw, include_text, include_html, period }) => {
    const slug = normPath(raw).replace(/^\/|\/$/g, '');
    const [p] = await db.select().from(s.posts).where(and(eq(s.posts.slug, slug), ne(s.posts.status, 'trash'))).limit(1);
    if (!p) {
      const r = (await redirectMap()).get(`/${slug}/`);
      return fail(r ? `/${slug}/ redirects (${r.code}) to ${r.to || '(gone)'}.` : `No article at /${slug}/. Use list_articles to find addresses.`);
    }
    const c = checkArticle(p);
    const r = parseRange({ range: period });
    const daily = await pathDaily(r, `/${slug}/`);
    const tags = await db.select({ name: s.tags.name }).from(s.postTags).innerJoin(s.tags, eq(s.tags.id, s.postTags.tagId)).where(eq(s.postTags.postId, p.id));
    const cats = await db.select({ name: s.categories.name }).from(s.postCategories).innerJoin(s.categories, eq(s.categories.id, s.postCategories.categoryId)).where(eq(s.postCategories.postId, p.id));
    const [cover] = p.coverMediaId ? await db.select({ id: s.media.id, path: s.media.path, alt: s.media.alt }).from(s.media).where(eq(s.media.id, p.coverMediaId)).limit(1) : [];
    const pending = await db.select({ id: s.seoSuggestions.id, kind: s.seoSuggestions.kind }).from(s.seoSuggestions)
      .where(and(eq(s.seoSuggestions.target, slug), eq(s.seoSuggestions.status, 'pending')));
    return json({
      slug, url: url(`/${slug}/`), status: p.status, h1: c.h1, published: p.publishedAt?.toISOString().slice(0, 10), updated: p.modifiedAt.toISOString().slice(0, 10),
      seo: { title: c.title, titleLength: c.title.length, ownTitle: !!p.seo.title, metaDescription: c.description, metaDescriptionLength: c.description.length,
        ownDescription: !!p.seo.description, robots: p.seo.robots || 'index, follow', canonical: p.seo.canonical || url(`/${slug}/`), focusKeyword: p.seo.focusKeyword || null,
        ogTitle: p.seo.ogTitle || null, ogDescription: p.seo.ogDescription || null },
      articleTitle: p.title, excerpt: p.excerpt, tags: tags.map((t) => t.name), categories: cats.map((x) => x.name),
      cover: cover ? { mediaId: cover.id, url: cover.path, alt: cover.alt } : null, words: c.stats.words, readingMinutes: p.readingMinutes,
      outline: c.stats.headings, internalLinks: c.stats.internalLinks, externalLinks: c.stats.externalLinks,
      images: { total: c.stats.images, withoutAlt: c.stats.imagesWithoutAlt },
      traffic: { period: `${period} days`, views: daily.reduce((a, d) => a + d.views, 0), visitors: daily.reduce((a, d) => a + d.visitors, 0) },
      issues: c.issues, pendingSuggestions: pending,
      ...(include_html ? { html: p.content } : {}),
      ...(include_text ? { text: p.content.replace(/<\/(p|h\d|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 60_000) } : {}),
    });
  });

  server.registerTool('audit_site', {
    title: 'Audit the whole blog', annotations: RO,
    description: 'Checks every published article and returns issue counts, duplicate titles/descriptions, and the articles to fix first (most-viewed with high-severity issues).',
    inputSchema: { period: days, top: z.number().int().min(1).max(50).default(15) },
  }, async ({ period, top }) => {
    const [rows, views] = await Promise.all([allArticles(), viewsByPath(period)]);
    const counts: Record<string, { severity: string; articles: number; example: string }> = {};
    const scored = rows.map((p) => {
      const c = checkArticle(p);
      for (const i of c.issues) { counts[i.code] ??= { severity: i.severity, articles: 0, example: i.message }; counts[i.code].articles++; }
      const v = views.get(`/${p.slug}/`) || 0;
      const weight = c.issues.reduce((a, i) => a + (i.severity === 'high' ? 3 : i.severity === 'medium' ? 2 : 1), 0);
      return { slug: p.slug, views: v, issues: c.issues.map((i) => i.code), score: weight * Math.log10(10 + v) };
    });
    return json({
      articles: rows.length, period: `${period} days`, issues: counts,
      duplicateTitles: dupes(rows.map((p) => ({ slug: p.slug, v: effectiveTitle(p.title, p.seo) }))).slice(0, 30),
      duplicateDescriptions: dupes(rows.map((p) => ({ slug: p.slug, v: effectiveDescription(p.excerpt, p.seo) }))).slice(0, 30),
      fixFirst: scored.filter((x) => x.issues.length).sort((a, b) => b.score - a.score).slice(0, top).map(({ score: _s, ...x }) => x),
    });
  });

  server.registerTool('get_page_seo', {
    title: 'SEO of the site pages', annotations: RO,
    description: 'The fixed pages (home, about, services, consultations, FAQ, contact, join as a lawyer, legal pages): their SEO title and description as Google sees them. Leave path empty for all of them.',
    inputSchema: { path: z.string().max(200).optional() },
  }, async ({ path }) => {
    const rows = await db.select().from(s.pageSeo);
    const byPath = new Map(rows.map((r) => [r.path, r]));
    const list = Object.entries(PAGES).filter(([p]) => !path || p === normPath(path)).map(([p, d]) => {
      const seo = byPath.get(p)?.seo || {};
      const title = seo.title || d.title, description = seo.description || d.description;
      return { path: p, url: url(p), seoTitle: title, seoTitleLength: title.length, metaDescription: description, metaDescriptionLength: description.length,
        ogTitle: seo.ogTitle || null, ogDescription: seo.ogDescription || null,
        robots: seo.robots || 'index, follow', updated: byPath.get(p)?.modifiedAt.toISOString().slice(0, 10) ?? null };
    });
    return list.length ? json(list) : fail(`Unknown page. Pages: ${Object.keys(PAGES).join(', ')}`);
  });

  server.registerTool('search_article_text', {
    title: 'Search inside articles', annotations: RO,
    description: 'Finds published articles whose text mentions a phrase, with a short excerpt around it. Use it to find related articles to link to, or to check what the site already says on a topic.',
    inputSchema: { phrase: z.string().min(2).max(100), limit: z.number().int().min(1).max(50).default(15) },
  }, async ({ phrase, limit }) => {
    const rows = await db.select({ slug: s.posts.slug, title: s.posts.title, content: s.posts.content }).from(s.posts)
      .where(and(eq(s.posts.status, 'published'), or(ilike(s.posts.content, `%${phrase}%`), ilike(s.posts.title, `%${phrase}%`)))).limit(limit);
    return json(rows.map((r) => {
      const t = r.content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const i = t.indexOf(phrase);
      return { slug: r.slug, url: url(`/${r.slug}/`), title: r.title, excerpt: i >= 0 ? '…' + t.slice(Math.max(0, i - 120), i + phrase.length + 120) + '…' : null };
    }));
  });

  server.registerTool('check_url', {
    title: 'What does this address do?', annotations: RO,
    description: 'For any address on bynh.sa: is it a live article, a page, a redirect (and where to), or a 404.',
    inputSchema: { path: z.string().min(1).max(500).describe('Path or full URL') },
  }, async ({ path }) => {
    const p = normPath(path);
    const map = await redirectMap();
    const hops: string[] = [];
    let at = p;
    for (let i = 0; i < 5 && map.has(at); i++) { const r = map.get(at)!; hops.push(`${at} → ${r.code} ${r.to || '(gone)'}`); if (!r.to || /^https?:/.test(r.to)) break; at = r.to; }
    if (hops.length) return json({ path: p, redirects: hops, endsAt: at, endsLive: await pathExists(at), chain: hops.length > 1 });
    if (p in PAGES || p === '/') return json({ path: p, is: 'page', url: url(p) });
    const slug = p.replace(/^\/|\/$/g, '');
    const [post] = await db.select({ status: s.posts.status }).from(s.posts).where(eq(s.posts.slug, slug)).limit(1);
    if (post) return json({ path: p, is: 'article', status: post.status, live: post.status === 'published' });
    if (await pathExists(p)) return json({ path: p, is: 'blog listing' });
    return json({ path: p, is: 'not found (404)' });
  });

  server.registerTool('list_redirects', {
    title: 'List redirects', annotations: RO,
    description: 'Redirects on the site (old address → new address), with how often each was used.',
    inputSchema: { search: z.string().max(100).optional(), limit: z.number().int().min(1).max(200).default(50) },
  }, async ({ search, limit }) => {
    const q = search?.trim();
    const rows = await db.select().from(s.redirects).where(q ? or(ilike(s.redirects.fromPath, `%${q}%`), ilike(s.redirects.toPath, `%${q}%`)) : undefined)
      .orderBy(desc(s.redirects.hits)).limit(limit);
    return json(rows.map((r) => ({ from: r.fromPath, to: r.toPath || null, code: r.code, hits: r.hits, lastUsed: r.lastHitAt?.toISOString().slice(0, 10) ?? null, note: r.note })));
  });

  server.registerTool('broken_links', {
    title: 'Broken links (404s)', annotations: RO,
    description: 'Addresses visitors asked for that do not exist, most-hit first, with where they came from. Candidates for redirects (suggest_redirect).',
    inputSchema: { period: days },
  }, async ({ period }) => {
    const rows = await notFound(parseRange({ range: period }));
    return json({ period: `${period} days`, notFound: rows.slice(0, 100).map((r) => ({ path: r.path, hits: r.hits, from: r.referrer, last: r.last?.slice(0, 10) })) });
  });

  server.registerTool('traffic', {
    title: 'Traffic', annotations: RO,
    description: 'Visitors and page views for the whole site (with top pages and sources) or, with path, for one page per day. Compares with the period before.',
    inputSchema: { period: days, path: z.string().max(500).optional() },
  }, async ({ period, path }) => {
    const r = parseRange({ range: period });
    if (path) {
      const p = normPath(path);
      const d = await pathDaily(r, p);
      return json({ path: p, period: `${period} days`, views: d.reduce((a, x) => a + x.views, 0), daily: d });
    }
    const [sum, pages, sources] = await Promise.all([summary(r), breakdown(r, 'path', 20), breakdown(r, 'source', 10)]);
    return json({ period: `${period} days`, now: sum.now, before: sum.before, topPages: pages, sources });
  });

  server.registerTool('list_terms', {
    title: 'Tags and categories', annotations: RO,
    description: 'Every tag and category with how many published articles use it. Use these names on articles (or suggest_term for a new one).',
  }, async () => {
    const [tags, cats] = await Promise.all([
      db.select({ name: s.tags.name, slug: s.tags.slug, description: s.tags.description, articles: sql<number>`count(${s.posts.id})::int` }).from(s.tags)
        .leftJoin(s.postTags, eq(s.postTags.tagId, s.tags.id)).leftJoin(s.posts, and(eq(s.posts.id, s.postTags.postId), eq(s.posts.status, 'published')))
        .groupBy(s.tags.id).orderBy(desc(sql`count(${s.posts.id})`)),
      db.select({ name: s.categories.name, slug: s.categories.slug, description: s.categories.description, articles: sql<number>`count(${s.posts.id})::int` }).from(s.categories)
        .leftJoin(s.postCategories, eq(s.postCategories.categoryId, s.categories.id)).leftJoin(s.posts, and(eq(s.posts.id, s.postCategories.postId), eq(s.posts.status, 'published')))
        .groupBy(s.categories.id).orderBy(desc(sql`count(${s.posts.id})`)),
    ]);
    return json({ tags, categories: cats });
  });

  server.registerTool('list_media', {
    title: 'Media library', annotations: RO,
    description: 'Images already on the site (search by file name, alt text or title). Use an id as cover_image, or its url inside an article.',
    inputSchema: { search: z.string().max(100).optional(), limit: z.number().int().min(1).max(100).default(30) },
  }, async ({ search, limit }) => {
    const q = search?.trim();
    const rows = await db.select({ id: s.media.id, path: s.media.path, alt: s.media.alt, title: s.media.title, width: s.media.width, height: s.media.height, mime: s.media.mime })
      .from(s.media).where(and(ilike(s.media.mime, 'image/%'), q ? or(ilike(s.media.path, `%${q}%`), ilike(s.media.alt, `%${q}%`), ilike(s.media.title, `%${q}%`)) : undefined))
      .orderBy(desc(s.media.id)).limit(limit);
    return json(rows.map((m) => ({ id: m.id, url: m.path, alt: m.alt, title: m.title, width: m.width, height: m.height })));
  });

  server.registerTool('list_suggestions', {
    title: 'List suggestions', annotations: RO,
    description: 'Suggestions made by agents and what happened to them (pending, approved, rejected, outdated).',
    inputSchema: { status: z.enum(['pending', 'approved', 'rejected', 'outdated', 'all']).default('pending'), limit: z.number().int().min(1).max(100).default(30) },
  }, async ({ status, limit }) => {
    const rows = await db.select().from(s.seoSuggestions).where(status === 'all' ? undefined : eq(s.seoSuggestions.status, status))
      .orderBy(desc(s.seoSuggestions.createdAt)).limit(limit);
    return json(rows.map((r) => ({ id: r.id, kind: r.kind, target: r.target, status: r.status, current: r.current, proposed: r.proposed, reason: r.reason,
      made: r.createdAt.toISOString().slice(0, 16), decided: r.decidedAt?.toISOString().slice(0, 16) ?? null })));
  });

  /* ---------------------------------------------------------------- suggest (queued for approval) */

  const W = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  const gate = () => (key.scope === 'suggest' ? null : fail('This key is read-only. Ask the site admin for a key with the "suggest" permission.'));
  const queued = (r: { ok: true; id: number } | { ok: false; error: string }) =>
    r.ok ? json({ queued: true, suggestionId: r.id, next: 'An editor will review it in the dashboard (اقتراحات الذكاء الاصطناعي). Nothing changed on the site yet.' }) : fail(r.error);
  const reason = z.string().min(10).max(1000).describe('Why: what is wrong now and why this is better (shown to the editor)');

  server.registerTool('suggest_article_seo', {
    title: 'Suggest SEO title/description for an article', annotations: W,
    description: 'Proposes a new SEO title and/or meta description for an article. Queued for an editor; replaces your earlier pending suggestion for the same article. Follow bynh://guidelines.',
    inputSchema: { slug: z.string().min(1).max(300), seo_title: z.string().min(10).max(120).optional(), meta_description: z.string().min(50).max(300).optional(), reason },
  }, async (a) => gate() ?? queued(await suggestPostSeo(key.id, a.slug, { title: a.seo_title, description: a.meta_description }, a.reason)));

  server.registerTool('suggest_page_seo', {
    title: 'Suggest SEO for a page', annotations: W,
    description: 'For the fixed pages (see get_page_seo for their paths): a new SEO title, meta description, social (Open Graph) title/description, or noindex. Queued for an editor.',
    inputSchema: { path: z.string().min(1).max(200), seo_title: z.string().min(10).max(120).optional(), meta_description: z.string().min(50).max(300).optional(),
      og_title: z.string().min(5).max(200).optional(), og_description: z.string().min(20).max(400).optional(), noindex: z.boolean().optional(), reason },
  }, async (a) => gate() ?? queued(await suggestPageSeo(key.id, a.path,
    { title: a.seo_title, description: a.meta_description, ogTitle: a.og_title, ogDescription: a.og_description, noindex: a.noindex }, a.reason)));

  server.registerTool('suggest_redirect', {
    title: 'Suggest a redirect', annotations: W,
    description: 'Proposes a permanent (301) redirect from a broken or retired address to the best live page. Refused if the old address is still live, or if the target is not a live page.',
    inputSchema: { from: z.string().min(2).max(500), to: z.string().min(1).max(500), reason },
  }, async (a) => gate() ?? queued(await suggestRedirect(key.id, a.from, a.to, a.reason)));

  server.registerTool('suggest_redirect_remove', {
    title: 'Suggest removing a redirect', annotations: { ...W, destructiveHint: true },
    description: 'Proposes deleting an existing redirect (e.g. a wrong one, or one that hides a page that should be live again). After removal the old address shows whatever is there now (a live page, or a 404).',
    inputSchema: { from: z.string().min(2).max(500), reason },
  }, async (a) => gate() ?? queued(await suggestRedirectRemove(key.id, a.from, a.reason)));

  const tagList = z.array(z.string().min(1).max(60)).max(20);
  const article = {
    seo_title: z.string().min(10).max(120).optional().describe('SEO title (shown in Google), ending with " | بينه"'),
    meta_description: z.string().min(50).max(300).optional(),
    focus_keyword: z.string().max(100).optional(),
    excerpt: z.string().max(600).optional().describe('Short summary shown on the blog list'),
    tags: tagList.optional().describe('Tag names (existing ones from list_terms, or new ones, created on approval)'),
    categories: tagList.optional().describe('Category names'),
    cover_image: z.string().max(40).optional().describe('mcp-image:<id> from upload_image, or the id of a library image (list_media)'),
  };

  server.registerTool('upload_image', {
    title: 'Upload an image for an article', annotations: { ...W, idempotentHint: false },
    description: 'Sends an image (JPG, PNG, WebP or GIF, up to 8 MB) for an article you will suggest: as base64, or as a public https URL the site downloads. Returns a reference "mcp-image:<id>" to use as <img src="mcp-image:<id>" alt="…"> in content_html, or as cover_image. The image stays private until an editor approves the suggestion that uses it; unused images are deleted after 7 days. Only use images you have the right to publish.',
    inputSchema: { image_base64: z.string().max(11_500_000).optional(), image_url: z.string().url().max(2000).optional(),
      filename: z.string().max(100).optional(), alt: z.string().min(3).max(300).describe('Arabic description of the image (alt text)') },
  }, async (a) => {
    const g = gate(); if (g) return g;
    try {
      const r = await stageImage(key.id, { base64: a.image_base64, url: a.image_url, filename: a.filename, alt: a.alt });
      return json({ ref: r.ref, width: r.width, height: r.height, bytes: r.bytes, use: `<img src="${r.ref}" alt="${a.alt}">  or  cover_image: "${r.ref}"` });
    } catch (e) { if (e instanceof ImageError) return fail(e.message); throw e; }
  });

  server.registerTool('suggest_article_create', {
    title: 'Suggest a new article', annotations: { ...W, idempotentHint: false },
    description: 'Proposes a new blog article. An editor reviews it (full preview) and publishes it or saves it as a draft. Read bynh://guidelines first; check that the topic is not already covered (search_article_text, list_articles).',
    inputSchema: {
      title: z.string().min(10).max(200).describe('Article title (the page h1)'),
      slug: z.string().max(200).optional().describe('Address, Arabic words joined with hyphens; made from the title if empty'),
      content_html: z.string().min(200).max(1_200_000).describe('Article body in HTML: p, h2, h3, ul/ol/li, a, img (src="mcp-image:<id>" or a library url), table, blockquote. No h1, no scripts or styles.'),
      ...article, status: z.enum(['published', 'draft']).default('published').describe('What you recommend; the editor decides'), reason,
    },
  }, async (a) => gate() ?? queued(await suggestArticleCreate(key.id, a as ArticleFields, a.reason)));

  server.registerTool('suggest_article_update', {
    title: 'Suggest changes to an article', annotations: W,
    description: 'Proposes changes to an existing article: give only the fields to change. content_html replaces the whole body (start from get_article include_html and keep what you do not change). new_slug changes the address (a 301 from the old one is added automatically). status publishes a draft or unpublishes. Every change for one article goes in one call; a new call replaces your pending one for that article.',
    inputSchema: {
      slug: z.string().min(1).max(300).describe('Current address of the article'),
      title: z.string().min(10).max(200).optional(), new_slug: z.string().max(200).optional(),
      content_html: z.string().min(200).max(1_200_000).optional(),
      ...article,
      canonical: z.string().max(500).optional().describe('Only when this article duplicates another: that page, as /path/ or https://…'),
      noindex: z.boolean().optional(), og_title: z.string().max(200).optional(), og_description: z.string().max(400).optional(),
      status: z.enum(['published', 'draft']).optional(), reason,
    },
  }, async (a) => gate() ?? queued(await suggestArticleUpdate(key.id, a.slug, { ...(a as ArticleFields), slug: a.new_slug }, a.reason)));

  server.registerTool('suggest_article_trash', {
    title: 'Suggest moving an article to trash', annotations: { ...W, destructiveHint: true },
    description: 'Proposes removing an article (duplicate, outdated, thin). On approval it moves to the trash (an editor can restore it) and its address 301-redirects to redirect_to (the closest live article; the blog if empty).',
    inputSchema: { slug: z.string().min(1).max(300), redirect_to: z.string().max(500).optional(), reason },
  }, async (a) => gate() ?? queued(await suggestArticleTrash(key.id, a.slug, a.redirect_to, a.reason)));

  server.registerTool('suggest_term', {
    title: 'Suggest a tag or category', annotations: W,
    description: 'Proposes a new tag/category, or a better name or description for an existing one (its address stays the same). Give "existing" (name or slug) to change one; leave it empty to create one.',
    inputSchema: { type: z.enum(['tag', 'category']), existing: z.string().max(200).optional(), name: z.string().min(2).max(60).optional(),
      description: z.string().max(1000).optional(), reason },
  }, async (a) => gate() ?? queued(await suggestTerm(key.id, a.type, a.existing, { name: a.name, description: a.description }, a.reason)));

  /* ---------------------------------------------------------------- prompts (ready-made tasks) */

  server.registerPrompt('weekly_seo_review', {
    title: 'Weekly SEO review', description: 'Audit the blog, fix the most important problems, check broken links.',
  }, () => ({ messages: [{ role: 'user', content: { type: 'text', text:
    'Do the weekly SEO review of bynh.sa. Read bynh://guidelines first. Then: 1) site_overview; 2) audit_site and pick the 5 articles to fix first; ' +
    '3) for each, get_article (include_text) and, if this key can suggest, suggest a better SEO title and/or meta description with a clear reason; ' +
    '4) broken_links for 30 days and suggest redirects for the ones with real traffic, pointing at the closest live article (search_article_text helps). ' +
    'Finish with a short report in Arabic: what you found, what you suggested, and anything a person should look at.' } }] }));

  server.registerPrompt('improve_article', {
    title: 'Improve one article', description: 'Full SEO check of one article with concrete suggestions.',
    argsSchema: { slug: z.string().describe('Article address') },
  }, ({ slug }) => ({ messages: [{ role: 'user', content: { type: 'text', text:
    `Review the SEO of the article "${slug}" on bynh.sa. Read bynh://guidelines, then get_article with include_text. Check its traffic. ` +
    'Suggest a better SEO title and meta description if they can be improved (with reasons), list related articles it should link to (search_article_text), ' +
    'and note content gaps (questions searchers ask that it does not answer). Answer in Arabic.' } }] }));

  server.registerPrompt('write_article', {
    title: 'Write a new article', description: 'Research the site, then propose a complete new article on a topic.',
    argsSchema: { topic: z.string().describe('Topic or search phrase, e.g. "إجراءات الطلاق في السعودية"') },
  }, ({ topic }) => ({ messages: [{ role: 'user', content: { type: 'text', text:
    `Write a new article for the bynh.sa blog about: "${topic}". Read bynh://guidelines first. Check the site does not already cover it ` +
    '(search_article_text, list_articles with search); if an article exists, suggest improving it with suggest_article_update instead. ' +
    'Plan the outline searchers need, write it in Arabic following the guidelines (h2/h3, FAQ, 2-5 internal links found with search_article_text), ' +
    'pick tags from list_terms, add an SEO title and meta description, then suggest_article_create with a clear reason. Report in Arabic what you proposed.' } }] }));

  return server;
}

