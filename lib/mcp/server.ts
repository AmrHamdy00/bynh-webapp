import 'server-only';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { and, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { SITE_URL, encPath } from '@/lib/content';
import { PAGES } from '@/lib/seo';
import { parseRange, summary, breakdown, notFound, pathDaily } from '@/lib/analytics';
import { checkArticle, effectiveTitle, effectiveDescription, LIMITS } from './seo-check';
import { suggestPostSeo, suggestPageSeo, suggestRedirect, normPath, pathExists } from './suggestions';
import { redirectMap } from '@/lib/redirects';
import type { McpKey } from './tokens';

/**
 * The bynh.sa MCP server: what an AI agent (Claude, or any MCP client) can see and do.
 * Read tools work with every key. Suggest tools need a "suggest" key, and only queue a proposal for an editor to
 * approve in the dashboard. No tool can publish, edit article text, change addresses, robots or canonicals, or read
 * users, leads or the audit log.
 */
export const GUIDELINES = `# bynh.sa SEO guidelines for AI agents

Site: بيّنه (bynh.sa), a Saudi legal-consultation app. Arabic (Saudi audience), right-to-left. Blog of ~450 legal articles plus
service pages. Every address on the site has ranked for years: addresses never change.

## What you can do
- Read: articles and pages with their SEO, site-wide audits, redirects, what any address does, broken links (404s), traffic.
- Suggest (with a "suggest" key): a new SEO title / meta description for an article or page, or a 301 redirect for a broken
  address. Each suggestion waits for a person to approve it in the dashboard. Always give a short reason a busy editor
  understands (what is wrong, why your version is better).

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
- Invent facts: numbers of lawyers, prices, ratings, laws, articles of law, deadlines. Use only what the article or page says.
- Promise legal outcomes or give legal advice of your own.
- Suggest a redirect away from a live article or page, or a chain of redirects (point straight at the final page).
- Suggest changes to many articles in one go without being asked: start with the highest-traffic or highest-severity ones.`;

const json = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 1) }] });
const fail = (msg: string) => ({ content: [{ type: 'text' as const, text: msg }], isError: true });
const url = (path: string) => SITE_URL + encPath(path);
const days = z.enum(['7', '30', '90', '365']).default('30').describe('Period in days');

async function viewsByPath(d: string) {
  const rows = await breakdown(parseRange({ range: d }), 'path', 5000);
  return new Map(rows.map((r) => [r.key, r.views]));
}

async function allArticles() {
  return db.select({ id: s.posts.id, slug: s.posts.slug, title: s.posts.title, excerpt: s.posts.excerpt, content: s.posts.content, seo: s.posts.seo,
    status: s.posts.status, publishedAt: s.posts.publishedAt, modifiedAt: s.posts.modifiedAt })
    .from(s.posts).where(eq(s.posts.status, 'published')).orderBy(desc(s.posts.publishedAt));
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
    description: 'Published articles with their SEO title/description lengths and views. Filter to find work: missing or bad descriptions, long titles, duplicates, noindex. Sort by views to start with what matters.',
    inputSchema: {
      search: z.string().max(100).optional().describe('Words in the title or address'),
      filter: z.enum(['all', 'missing_description', 'long_title', 'long_description', 'short_description', 'no_seo_title', 'duplicate_title', 'duplicate_description', 'noindex', 'thin', 'few_internal_links'])
        .default('all'),
      sort: z.enum(['views', 'newest', 'oldest', 'least_recently_updated']).default('views'),
      period: days, limit: z.number().int().min(1).max(100).default(25), offset: z.number().int().min(0).default(0),
    },
  }, async ({ search, filter, sort, period, limit, offset }) => {
    const [rows, views] = await Promise.all([allArticles(), viewsByPath(period)]);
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
        slug: x.p.slug, url: url(`/${x.p.slug}/`), articleTitle: x.p.title, seoTitle: x.title, seoTitleLength: x.title.length,
        metaDescription: x.description, metaDescriptionLength: x.description.length, hasOwnDescription: !!x.p.seo.description,
        views: x.views, published: x.p.publishedAt?.toISOString().slice(0, 10), updated: x.p.modifiedAt.toISOString().slice(0, 10),
      })),
    });
  });

  server.registerTool('get_article', {
    title: 'Get one article', annotations: RO,
    description: 'Everything about one article: SEO as Google sees it, outline (headings), internal links, images, traffic, and an issue list with fixes. Set include_text to also get the article text (plain, for reading).',
    inputSchema: { slug: z.string().min(1).max(300).describe('Address of the article, e.g. "استشارة-قانونية-مجانية-في-السعودية" or its full URL'),
      include_text: z.boolean().default(false), period: days },
  }, async ({ slug: raw, include_text, period }) => {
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
    const pending = await db.select({ id: s.seoSuggestions.id, proposed: s.seoSuggestions.proposed }).from(s.seoSuggestions)
      .where(and(eq(s.seoSuggestions.target, slug), eq(s.seoSuggestions.status, 'pending')));
    return json({
      slug, url: url(`/${slug}/`), status: p.status, h1: c.h1, published: p.publishedAt?.toISOString().slice(0, 10), updated: p.modifiedAt.toISOString().slice(0, 10),
      seo: { title: c.title, titleLength: c.title.length, ownTitle: !!p.seo.title, metaDescription: c.description, metaDescriptionLength: c.description.length,
        ownDescription: !!p.seo.description, robots: p.seo.robots || 'index, follow', canonical: p.seo.canonical || url(`/${slug}/`), focusKeyword: p.seo.focusKeyword || null },
      tags: tags.map((t) => t.name), words: c.stats.words, readingMinutes: p.readingMinutes,
      outline: c.stats.headings, internalLinks: c.stats.internalLinks, externalLinks: c.stats.externalLinks,
      images: { total: c.stats.images, withoutAlt: c.stats.imagesWithoutAlt },
      traffic: { period: `${period} days`, views: daily.reduce((a, d) => a + d.views, 0), visitors: daily.reduce((a, d) => a + d.visitors, 0) },
      issues: c.issues, pendingSuggestions: pending,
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

  const W = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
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
    title: 'Suggest SEO title/description for a page', annotations: W,
    description: 'Same as suggest_article_seo, for the fixed pages (see get_page_seo for their paths).',
    inputSchema: { path: z.string().min(1).max(200), seo_title: z.string().min(10).max(120).optional(), meta_description: z.string().min(50).max(300).optional(), reason },
  }, async (a) => gate() ?? queued(await suggestPageSeo(key.id, a.path, { title: a.seo_title, description: a.meta_description }, a.reason)));

  server.registerTool('suggest_redirect', {
    title: 'Suggest a redirect', annotations: W,
    description: 'Proposes a permanent (301) redirect from a broken or retired address to the best live page. Refused if the old address is still live, or if the target is not a live page.',
    inputSchema: { from: z.string().min(2).max(500), to: z.string().min(1).max(500), reason },
  }, async (a) => gate() ?? queued(await suggestRedirect(key.id, a.from, a.to, a.reason)));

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

  return server;
}

