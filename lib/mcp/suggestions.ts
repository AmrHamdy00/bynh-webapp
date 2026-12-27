import 'server-only';
import { revalidatePath, revalidateTag } from 'next/cache';
import { and, eq, inArray, ne, or } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import type { Seo } from '@/lib/db/schema';
import type { Role } from '@/lib/auth/session';
import { sha256 } from '@/lib/auth/crypto';
import { cleanText, sanitizePostHtml, slugify } from '@/lib/sanitize';
import { PAGES, PAGES_TAG } from '@/lib/seo';
import { POSTS_TAG } from '@/lib/posts';
import { invalidateRedirects, redirectMap } from '@/lib/redirects';
import { landingAt } from '@/lib/landing-map';
import { savePost, trashPosts, RESERVED, type PostInput, type SeoInput } from '@/lib/post-write';
import { effectiveTitle, effectiveDescription } from './seo-check';
import { ImageError, publishImages, publishOne, stageInlineImages, toReview, REVIEW, REVIEW_RE } from './uploads';

/**
 * Changes proposed by AI agents: SEO, new articles, article edits (text, title, address, tags, cover, SEO, publish
 * state), trashing, tags/categories, redirects. An agent can only *suggest*; an editor approves or rejects each one in the
 * dashboard (/admin/suggestions/). Approving applies it with the dashboard's own code (lib/post-write.ts: sanitizing,
 * revision, automatic 301 on an address change, audit log, cache refresh), in the approving editor's name.
 * Each suggestion keeps a snapshot of what was live when it was made: if a person changed that in the meantime, the
 * suggestion is marked outdated instead of overwriting their work.
 */
export type Kind = 'post_seo' | 'page_seo' | 'redirect' | 'redirect_remove' | 'post_create' | 'post_update' | 'post_trash' | 'term';
type Result = { ok: true; id: number } | { ok: false; error: string };

export const normPath = (p: string) => {
  let x = String(p || '').trim();
  try { x = decodeURIComponent(x); } catch {}
  x = x.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '');
  if (!x.startsWith('/')) x = '/' + x;
  return x.includes('.') || x.endsWith('/') ? x : x + '/';
};

const clean = (v: unknown, max: number) => (v == null ? undefined : cleanText(v, max) || undefined);
const BLOG = '/المدونة/';

async function livePostBySlug(slug: string) {
  const [p] = await db.select().from(s.posts).where(and(eq(s.posts.slug, slug), ne(s.posts.status, 'trash'))).limit(1);
  return p || null;
}

/** A newer suggestion for the same thing replaces the older pending one. */
async function supersede(kind: Kind, target: string) {
  await db.update(s.seoSuggestions).set({ status: 'outdated' })
    .where(and(eq(s.seoSuggestions.kind, kind), eq(s.seoSuggestions.target, target), eq(s.seoSuggestions.status, 'pending')));
}

export async function suggestPostSeo(tokenId: number, slugIn: string, input: { title?: string; description?: string }, reason: string): Promise<Result> {
  const slug = normPath(slugIn).replace(/^\/|\/$/g, '');
  const p = await livePostBySlug(slug);
  if (!p) return { ok: false, error: `No article at /${slug}/.` };
  const proposed = { title: clean(input.title, 120), description: clean(input.description, 300) };
  if (!proposed.title && !proposed.description) return { ok: false, error: 'Give a new seo_title and/or meta_description.' };
  if (proposed.title === p.seo.title && proposed.description === p.seo.description) return { ok: false, error: 'That is what the article already has.' };
  await supersede('post_seo', slug);
  const [row] = await db.insert(s.seoSuggestions).values({
    kind: 'post_seo', target: slug, postId: p.id, tokenId, reason: cleanText(reason, 1000),
    current: { title: p.seo.title ?? null, description: p.seo.description ?? null, shownTitle: effectiveTitle(p.title, p.seo), shownDescription: effectiveDescription(p.excerpt, p.seo) },
    proposed: Object.fromEntries(Object.entries(proposed).filter(([, v]) => v)),
  }).returning({ id: s.seoSuggestions.id });
  return { ok: true, id: row.id };
}

export type PageSeoInput = { title?: string; description?: string; ogTitle?: string; ogDescription?: string; noindex?: boolean };

export async function suggestPageSeo(tokenId: number, pathIn: string, input: PageSeoInput, reason: string): Promise<Result> {
  const path = normPath(pathIn);
  if (!(path in PAGES)) return { ok: false, error: `Not one of the site's pages. Pages: ${Object.keys(PAGES).join(', ')}` };
  const [row] = await db.select().from(s.pageSeo).where(eq(s.pageSeo.path, path)).limit(1);
  const seo: Seo = row?.seo || {};
  const noindexNow = /noindex/i.test(seo.robots || '');
  const proposed = { title: clean(input.title, 120), description: clean(input.description, 300), ogTitle: clean(input.ogTitle, 200), ogDescription: clean(input.ogDescription, 400),
    noindex: input.noindex === undefined || input.noindex === noindexNow ? undefined : input.noindex };
  if (Object.values(proposed).every((v) => v === undefined)) return { ok: false, error: 'Give at least one change: seo_title, meta_description, og_title, og_description or noindex.' };
  const page = PAGES[path as keyof typeof PAGES];
  await supersede('page_seo', path);
  const [ins] = await db.insert(s.seoSuggestions).values({
    kind: 'page_seo', target: path, tokenId, reason: cleanText(reason, 1000),
    current: { title: seo.title ?? null, description: seo.description ?? null, shownTitle: seo.title || page.title, shownDescription: seo.description || page.description,
      ogTitle: seo.ogTitle ?? null, ogDescription: seo.ogDescription ?? null, noindex: noindexNow },
    proposed: Object.fromEntries(Object.entries(proposed).filter(([, v]) => v !== undefined)),
  }).returning({ id: s.seoSuggestions.id });
  return { ok: true, id: ins.id };
}

/** Where a path ends up on this site: a live article, a page, the blog, or nothing. */
export async function pathExists(path: string) {
  if (path === '/' || path in PAGES || path === BLOG || /^\/المدونة\/page\/\d+\/$/.test(path)) return true;
  if (await landingAt(path)) return true;
  const p = await livePostBySlug(path.replace(/^\/|\/$/g, ''));
  return !!p && p.status === 'published';
}

export async function suggestRedirect(tokenId: number, fromIn: string, toIn: string, reason: string): Promise<Result> {
  const from = normPath(fromIn), to = normPath(toIn);
  if (from === to) return { ok: false, error: 'From and to are the same.' };
  if (from === '/' || /^\/(admin|api|_next|wp-content|img|assets)\b/.test(from)) return { ok: false, error: 'That address cannot be redirected.' };
  if (await pathExists(from)) return { ok: false, error: `${from} is a live page or article: redirecting it would hide it. A person must unpublish it first.` };
  if (!(await pathExists(to))) {
    const r = (await redirectMap()).get(to);
    return { ok: false, error: r ? `${to} itself redirects to ${r.to || '(gone)'}: point straight at the final page.` : `${to} is not a live page or article.` };
  }
  const [cur] = await db.select().from(s.redirects).where(eq(s.redirects.fromPath, from)).limit(1);
  if (cur && cur.toPath === to && cur.code === 301) return { ok: false, error: 'That redirect already exists.' };
  await supersede('redirect', from);
  const [ins] = await db.insert(s.seoSuggestions).values({
    kind: 'redirect', target: from, tokenId, reason: cleanText(reason, 1000),
    current: cur ? { to: cur.toPath, code: cur.code } : {}, proposed: { to, code: 301 },
  }).returning({ id: s.seoSuggestions.id });
  return { ok: true, id: ins.id };
}

export async function suggestRedirectRemove(tokenId: number, fromIn: string, reason: string): Promise<Result> {
  const from = normPath(fromIn);
  const [cur] = await db.select().from(s.redirects).where(eq(s.redirects.fromPath, from)).limit(1);
  if (!cur) return { ok: false, error: `There is no redirect from ${from}.` };
  await supersede('redirect_remove', from);
  const [ins] = await db.insert(s.seoSuggestions).values({
    kind: 'redirect_remove', target: from, tokenId, reason: cleanText(reason, 1000),
    current: { to: cur.toPath, code: cur.code, hits: cur.hits, fromIsLive: await pathExists(from) }, proposed: { remove: true },
  }).returning({ id: s.seoSuggestions.id });
  return { ok: true, id: ins.id };
}

/* ---------------------------------------------------------------- articles */

export type ArticleFields = {
  title?: string; slug?: string; content_html?: string; excerpt?: string;
  seo_title?: string; meta_description?: string; focus_keyword?: string; canonical?: string; noindex?: boolean; og_title?: string; og_description?: string;
  tags?: string[]; categories?: string[];
  /** mcp-image:<id> (upload_image) or the id of a media-library file (list_media); "" removes the cover */
  cover_image?: string;
  status?: 'published' | 'draft';
};
const MAX_HTML = 300_000;

const names = (v: string[] | undefined) => v === undefined ? undefined : [...new Set(v.map((x) => cleanText(x, 60)).filter(Boolean))].slice(0, 20);

async function postTerms(postId: number) {
  const [tags, cats] = await Promise.all([
    db.select({ id: s.tags.id, name: s.tags.name }).from(s.postTags).innerJoin(s.tags, eq(s.tags.id, s.postTags.tagId)).where(eq(s.postTags.postId, postId)),
    db.select({ id: s.categories.id, name: s.categories.name }).from(s.postCategories).innerJoin(s.categories, eq(s.categories.id, s.postCategories.categoryId)).where(eq(s.postCategories.postId, postId)),
  ]);
  return { tags, cats };
}
const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

/** The cover as stored in a suggestion: { upload: id } (staged image), { media: id } (library), or null (none). */
async function resolveCover(tokenId: number, v: string): Promise<{ upload: number } | { media: number; path: string } | null> {
  const x = v.trim();
  if (!x) return null;
  const up = x.match(/^mcp-image:(\d+)$/);
  if (up) {
    const [u] = await db.select({ id: s.mcpUploads.id, tokenId: s.mcpUploads.tokenId }).from(s.mcpUploads).where(eq(s.mcpUploads.id, Number(up[1]))).limit(1);
    if (!u || u.tokenId !== tokenId) throw new ImageError(`Unknown image ${x}. Upload it with upload_image first.`);
    return { upload: u.id };
  }
  const id = Number(x);
  const [m] = Number.isInteger(id) && id > 0 ? await db.select({ id: s.media.id, path: s.media.path, mime: s.media.mime }).from(s.media).where(eq(s.media.id, id)).limit(1) : [];
  if (!m || !m.mime.startsWith('image/')) throw new ImageError(`No image with id ${x} in the media library (list_media), and not an mcp-image: reference.`);
  return { media: m.id, path: m.path };
}

/** The article body an agent sends: inline data: images staged, image references checked, then the dashboard's sanitizer. */
async function prepareHtml(tokenId: number, html: string) {
  if (html.length > MAX_HTML * 4) throw new ImageError('Article too long.');
  const staged = await stageInlineImages(tokenId, html);
  const clean = sanitizePostHtml(await toReview(tokenId, staged));
  if (clean.length > MAX_HTML) throw new ImageError(`Article too long (${clean.length} characters of HTML, at most ${MAX_HTML}).`);
  return clean;
}
const textLength = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;

export async function suggestArticleCreate(tokenId: number, f: ArticleFields, reason: string): Promise<Result> {
  const title = clean(f.title, 200);
  if (!title) return { ok: false, error: 'title is required.' };
  const slug = slugify(clean(f.slug, 200) || title);
  if (!slug || RESERVED.has(slug)) return { ok: false, error: 'That address is not valid or is reserved. Give another slug.' };
  const [taken] = await db.select({ id: s.posts.id, status: s.posts.status }).from(s.posts).where(eq(s.posts.slug, slug)).limit(1);
  if (taken) return { ok: false, error: `/${slug}/ is already used by an article (${taken.status}). Choose another slug, or suggest_article_update that one.` };
  if ((await redirectMap()).has(`/${slug}/`)) return { ok: false, error: `/${slug}/ is an old address that redirects elsewhere. Choose another slug.` };
  try {
    const content = await prepareHtml(tokenId, String(f.content_html || ''));
    if (textLength(content) < 200) return { ok: false, error: 'The article text is too short (at least 200 characters of text).' };
    const cover = f.cover_image ? await resolveCover(tokenId, f.cover_image) : null;
    const proposed = {
      title, slug, content, excerpt: clean(f.excerpt, 600) ?? '',
      seo: { title: clean(f.seo_title, 120), description: clean(f.meta_description, 300), focusKeyword: clean(f.focus_keyword, 100), canonical: clean(f.canonical, 500),
        noindex: f.noindex || undefined, ogTitle: clean(f.og_title, 200), ogDescription: clean(f.og_description, 400) },
      tags: names(f.tags) ?? [], categories: names(f.categories) ?? [], cover, status: f.status === 'draft' ? 'draft' : 'published',
    };
    await supersede('post_create', slug);
    const [ins] = await db.insert(s.seoSuggestions).values({ kind: 'post_create', target: slug, tokenId, reason: cleanText(reason, 1000), current: {}, proposed })
      .returning({ id: s.seoSuggestions.id });
    return { ok: true, id: ins.id };
  } catch (e) {
    if (e instanceof ImageError) return { ok: false, error: e.message };
    throw e;
  }
}

/** Fields of a live post in the shape a suggestion compares (what "current" snapshots). */
function snapshot(p: typeof s.posts.$inferSelect, terms: Awaited<ReturnType<typeof postTerms>>) {
  return {
    title: p.title, slug: p.slug, excerpt: p.excerpt, contentHash: sha256(p.content), status: p.status, coverMediaId: p.coverMediaId,
    seo_title: p.seo.title ?? null, meta_description: p.seo.description ?? null, focus_keyword: p.seo.focusKeyword ?? null, canonical: p.seo.canonical ?? null,
    noindex: /noindex/i.test(p.seo.robots || ''), og_title: p.seo.ogTitle ?? null, og_description: p.seo.ogDescription ?? null,
    tags: terms.tags.map((t) => t.name), categories: terms.cats.map((c) => c.name),
  };
}
type Snap = ReturnType<typeof snapshot>;

export async function suggestArticleUpdate(tokenId: number, slugIn: string, f: ArticleFields, reason: string): Promise<Result> {
  const slug = normPath(slugIn).replace(/^\/|\/$/g, '');
  const p = await livePostBySlug(slug);
  if (!p) return { ok: false, error: `No article at /${slug}/.` };
  const snap = snapshot(p, await postTerms(p.id));
  const proposed: Record<string, unknown> = {}, current: Record<string, unknown> = {};
  const put = (k: keyof Snap, v: unknown, now: unknown = snap[k]) => { if (v !== undefined && JSON.stringify(v) !== JSON.stringify(now)) { proposed[k] = v; current[k] = snap[k]; } };
  try {
    put('title', clean(f.title, 200));
    if (f.slug !== undefined) {
      const ns = slugify(cleanText(f.slug, 200));
      if (!ns || RESERVED.has(ns)) return { ok: false, error: 'The new slug is not valid or is reserved.' };
      if (ns !== p.slug) {
        const [taken] = await db.select({ id: s.posts.id }).from(s.posts).where(eq(s.posts.slug, ns)).limit(1);
        if (taken) return { ok: false, error: `/${ns}/ is used by another article.` };
      }
      put('slug', ns);
    }
    put('excerpt', f.excerpt === undefined ? undefined : cleanText(f.excerpt, 600));
    if (f.content_html !== undefined) {
      const content = await prepareHtml(tokenId, f.content_html);
      if (textLength(content) < 200) return { ok: false, error: 'The new article text is too short (at least 200 characters of text).' };
      if (content !== p.content) { proposed.content = content; current.contentHash = snap.contentHash; }
    }
    put('seo_title', f.seo_title === undefined ? undefined : clean(f.seo_title, 120) ?? null);
    put('meta_description', f.meta_description === undefined ? undefined : clean(f.meta_description, 300) ?? null);
    put('focus_keyword', f.focus_keyword === undefined ? undefined : clean(f.focus_keyword, 100) ?? null);
    if (f.canonical !== undefined && f.canonical && !/^(\/|https:\/\/)/.test(f.canonical)) return { ok: false, error: 'canonical must start with / or https://' };
    put('canonical', f.canonical === undefined ? undefined : clean(f.canonical, 500) ?? null);
    put('noindex', f.noindex);
    put('og_title', f.og_title === undefined ? undefined : clean(f.og_title, 200) ?? null);
    put('og_description', f.og_description === undefined ? undefined : clean(f.og_description, 400) ?? null);
    const t = names(f.tags), c = names(f.categories);
    if (t && !sameSet(t, snap.tags)) { proposed.tags = t; current.tags = snap.tags; }
    if (c && !sameSet(c, snap.categories)) { proposed.categories = c; current.categories = snap.categories; }
    if (f.cover_image !== undefined) {
      const cover = await resolveCover(tokenId, f.cover_image);
      const same = cover ? 'media' in cover && cover.media === p.coverMediaId : !p.coverMediaId;
      if (!same) { proposed.cover = cover; current.coverMediaId = snap.coverMediaId; }
    }
    if (f.status !== undefined && f.status !== snap.status && !(f.status === 'published' && snap.status === 'scheduled')) { proposed.status = f.status; current.status = snap.status; }
  } catch (e) {
    if (e instanceof ImageError) return { ok: false, error: e.message };
    throw e;
  }
  if (!Object.keys(proposed).length) return { ok: false, error: 'Nothing to change: every field you gave is what the article already has.' };
  await supersede('post_update', slug);
  const [ins] = await db.insert(s.seoSuggestions).values({ kind: 'post_update', target: slug, postId: p.id, tokenId, reason: cleanText(reason, 1000), current, proposed })
    .returning({ id: s.seoSuggestions.id });
  return { ok: true, id: ins.id };
}

export async function suggestArticleTrash(tokenId: number, slugIn: string, redirectTo: string | undefined, reason: string): Promise<Result> {
  const slug = normPath(slugIn).replace(/^\/|\/$/g, '');
  const p = await livePostBySlug(slug);
  if (!p) return { ok: false, error: `No article at /${slug}/.` };
  const to = redirectTo ? normPath(redirectTo) : BLOG;
  if (to === `/${slug}/`) return { ok: false, error: 'An article cannot redirect to itself.' };
  if (!(await pathExists(to))) return { ok: false, error: `${to} is not a live page or article. Redirect to a live one (or leave redirect_to empty for the blog).` };
  await supersede('post_trash', slug);
  const [ins] = await db.insert(s.seoSuggestions).values({ kind: 'post_trash', target: slug, postId: p.id, tokenId, reason: cleanText(reason, 1000),
    current: { title: p.title, status: p.status }, proposed: { redirectTo: to } }).returning({ id: s.seoSuggestions.id });
  return { ok: true, id: ins.id };
}

/* ---------------------------------------------------------------- tags & categories */

export async function suggestTerm(tokenId: number, type: 'tag' | 'category', existing: string | undefined, input: { name?: string; description?: string }, reason: string): Promise<Result> {
  const table = type === 'tag' ? s.tags : s.categories;
  const name = clean(input.name, 60), description = input.description === undefined ? undefined : cleanText(input.description, 1000);
  let cur: { id: number; slug: string; name: string; description: string } | undefined;
  if (existing) {
    const key = cleanText(existing, 200);
    [cur] = await db.select().from(table).where(or(eq(table.slug, slugify(key)), eq(table.name, key))).limit(1);
    if (!cur) return { ok: false, error: `No ${type} called "${existing}". list_terms shows them.` };
  } else {
    if (!name) return { ok: false, error: 'name is required for a new one.' };
    const [dupe] = await db.select({ id: table.id }).from(table).where(or(eq(table.slug, slugify(name)), eq(table.name, name))).limit(1);
    if (dupe) return { ok: false, error: `A ${type} with that name already exists: pass it as "existing" to change it.` };
  }
  const proposed = Object.fromEntries(Object.entries({ name: name !== cur?.name ? name : undefined, description: description !== cur?.description ? description : undefined }).filter(([, v]) => v !== undefined));
  if (!Object.keys(proposed).length) return { ok: false, error: 'Nothing to change.' };
  const target = `${type}:${cur?.slug ?? slugify(name!)}`;
  await supersede('term', target);
  const [ins] = await db.insert(s.seoSuggestions).values({ kind: 'term', target, tokenId, reason: cleanText(reason, 1000),
    current: cur ? { type, id: cur.id, slug: cur.slug, name: cur.name, description: cur.description } : { type }, proposed }).returning({ id: s.seoSuggestions.id });
  return { ok: true, id: ins.id };
}

/* ---------------------------------------------------------------- approving (dashboard) */

/** Imported Yoast data repeats the title/description in Open Graph, Twitter and JSON-LD: keep them in step. */
function follow(seo: Seo, schema: unknown, change: { title?: string; description?: string }, base: { title: string; description: string }) {
  const next: Seo = { ...seo };
  let json = schema == null ? null : JSON.stringify(schema);
  const swap = (oldV: string, newV: string) => { if (json && oldV) json = json.split(JSON.stringify(oldV).slice(1, -1)).join(JSON.stringify(newV).slice(1, -1)); };
  // a social copy follows when it repeated the old text, or when there was no own text (then it was generated too)
  if (change.title) {
    const own = !!seo.title, old = seo.title || base.title;
    next.title = change.title;
    if (seo.ogTitle && (!own || seo.ogTitle === old)) next.ogTitle = change.title;
    if (seo.twitterTitle && (!own || seo.twitterTitle === old)) next.twitterTitle = change.title;
    swap(old, change.title);
  }
  if (change.description) {
    const own = !!seo.description, old = seo.description || base.description;
    next.description = change.description;
    if (seo.ogDescription && (!own || seo.ogDescription === old)) next.ogDescription = change.description;
    if (seo.twitterDescription && (!own || seo.twitterDescription === old)) next.twitterDescription = change.description;
    swap(old, change.description);
  }
  return { seo: Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as Seo, schema: json == null ? schema : JSON.parse(json) };
}

const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
type Approver = { id: number; role: Role };
type Decision = { ok?: string; error?: string; postId?: number };

/** Tag / category names → ids of the existing ones, plus the names to create. */
async function termIds(kind: 'tag' | 'category', list: string[]) {
  const table = kind === 'tag' ? s.tags : s.categories;
  const ids: number[] = [], create: string[] = [];
  for (const name of list) {
    const [row] = await db.select({ id: table.id }).from(table).where(or(eq(table.name, name), eq(table.slug, slugify(name)))).limit(1);
    if (row) ids.push(row.id); else create.push(name);
  }
  return { ids, create };
}

type CoverRef = { upload: number } | { media: number } | null;
async function coverId(c: CoverRef, userId: number) {
  if (!c) return null;
  if ('upload' in c) return (await publishOne(c.upload, userId)).id;
  const [m] = await db.select({ id: s.media.id }).from(s.media).where(eq(s.media.id, c.media)).limit(1);
  if (!m) throw new ImageError('صورة الغلاف المقترحة لم تعد موجودة في مكتبة الوسائط.');
  return m.id;
}

const seoOf = (seo: Seo): SeoInput => ({ title: seo.title, description: seo.description, canonical: seo.canonical, noindex: /noindex/i.test(seo.robots || ''),
  ogTitle: seo.ogTitle, ogDescription: seo.ogDescription, focusKeyword: seo.focusKeyword });

/**
 * Approve (apply) or reject a suggestion. `publish` (new articles only): true = publish now, false = save as a draft,
 * undefined = what the agent asked for. Applied in the approving editor's name, like their own edit.
 */
export async function decideSuggestion(id: number, me: Approver, approve: boolean, opts: { publish?: boolean } = {}): Promise<Decision> {
  const userId = me.id;
  const [sg] = await db.select().from(s.seoSuggestions).where(eq(s.seoSuggestions.id, id)).limit(1);
  if (!sg || sg.status !== 'pending') return { error: 'This suggestion was already handled.' };
  const done = (status: 'approved' | 'rejected' | 'outdated') =>
    db.update(s.seoSuggestions).set({ status, decidedBy: userId, decidedAt: new Date() }).where(eq(s.seoSuggestions.id, id));
  const audit = (action: string, data: unknown) => db.insert(s.auditLog).values({ userId, action, entity: 'suggestion', entityId: String(id), data: data as never });
  const outdated = async (msg: string) => { await done('outdated'); await audit('suggestion.outdated', { kind: sg.kind, target: sg.target }); return { error: msg }; };

  if (!approve) { await done('rejected'); await audit('suggestion.reject', { kind: sg.kind, target: sg.target }); return { ok: 'تم الرفض.' }; }
  const cur = sg.current as Record<string, unknown>;
  const pro = sg.proposed as Record<string, any>;   // eslint-disable-line @typescript-eslint/no-explicit-any
  let postId: number | undefined;

  try {
    if (sg.kind === 'post_seo') {
      const [p] = sg.postId ? await db.select().from(s.posts).where(eq(s.posts.id, sg.postId)).limit(1) : [];
      if (!p) return outdated('المقال لم يعد موجوداً.');
      if (!same(p.seo.title, cur.title) || !same(p.seo.description, cur.description)) return outdated('تغيّر سيو المقال بعد الاقتراح، فلم يُطبّق. اطلب اقتراحاً جديداً.');
      const base = { title: effectiveTitle(p.title, {}), description: effectiveDescription(p.excerpt, {}) };
      const n = follow(p.seo, p.schema, pro, base);
      const now = new Date();
      await db.transaction(async (tx) => {
        await tx.update(s.posts).set({ seo: n.seo, schema: n.schema as never, modifiedAt: now }).where(eq(s.posts.id, p.id));
        await tx.insert(s.postRevisions).values({ postId: p.id, title: p.title, content: p.content, excerpt: p.excerpt, seo: n.seo, userId, at: now });
      });
      revalidateTag(POSTS_TAG); revalidatePath(`/${p.slug}/`);
      postId = p.id;
    } else if (sg.kind === 'page_seo') {
      const [row] = await db.select().from(s.pageSeo).where(eq(s.pageSeo.path, sg.target)).limit(1);
      const seo: Seo = row?.seo || {};
      if (!same(seo.title, cur.title) || !same(seo.description, cur.description)
        || ('ogTitle' in pro && !same(seo.ogTitle, cur.ogTitle)) || ('ogDescription' in pro && !same(seo.ogDescription, cur.ogDescription))
        || ('noindex' in pro && /noindex/i.test(seo.robots || '') !== cur.noindex)) return outdated('تغيّر سيو الصفحة بعد الاقتراح، فلم يُطبّق.');
      const page = PAGES[sg.target as keyof typeof PAGES];
      const n = follow(seo, row?.schema ?? null, pro, { title: page.title, description: page.description });
      if (pro.ogTitle) n.seo.ogTitle = pro.ogTitle;
      if (pro.ogDescription) n.seo.ogDescription = pro.ogDescription;
      if ('noindex' in pro) n.seo.robots = pro.noindex ? 'noindex, follow' : seo.robots && !/noindex/i.test(seo.robots) ? seo.robots : undefined;
      const next = Object.fromEntries(Object.entries(n.seo).filter(([, v]) => v !== undefined)) as Seo;
      await db.insert(s.pageSeo).values({ path: sg.target, name: row?.name || sg.target, seo: next, schema: n.schema as never, modifiedAt: new Date() })
        .onConflictDoUpdate({ target: s.pageSeo.path, set: { seo: next, schema: n.schema as never, modifiedAt: new Date() } });
      revalidateTag(PAGES_TAG); revalidatePath(sg.target);
    } else if (sg.kind === 'redirect') {
      const [r] = await db.select().from(s.redirects).where(eq(s.redirects.fromPath, sg.target)).limit(1);
      if (!same(r?.toPath, cur.to)) return outdated('تغيّر هذا التحويل بعد الاقتراح، فلم يُطبّق.');
      if (await pathExists(sg.target)) return outdated('أصبح هذا الرابط صفحة حية، فلن يُحوَّل.');
      await db.insert(s.redirects).values({ fromPath: sg.target, toPath: pro.to, code: 301, note: `AI suggestion #${id}` })
        .onConflictDoUpdate({ target: s.redirects.fromPath, set: { toPath: pro.to, code: 301 } });
      invalidateRedirects();
    } else if (sg.kind === 'redirect_remove') {
      const [r] = await db.select().from(s.redirects).where(eq(s.redirects.fromPath, sg.target)).limit(1);
      if (!r || !same(r.toPath, cur.to)) return outdated('تغيّر هذا التحويل أو حُذف بعد الاقتراح.');
      await db.delete(s.redirects).where(eq(s.redirects.fromPath, sg.target));
      invalidateRedirects();
    } else if (sg.kind === 'post_create') {
      const [taken] = await db.select({ id: s.posts.id }).from(s.posts).where(eq(s.posts.slug, pro.slug)).limit(1);
      if (taken) return outdated(`الرابط /${pro.slug}/ أصبح مستخدماً لمقال آخر.`);
      const [tags, cats] = await Promise.all([termIds('tag', pro.tags || []), termIds('category', pro.categories || [])]);
      const content = await publishImages(pro.content, userId);
      const r = await savePost({
        title: pro.title, slug: pro.slug, status: (opts.publish ?? pro.status !== 'draft') ? 'published' : 'draft', publishedAt: null,
        content, excerpt: pro.excerpt || '', seo: pro.seo || {}, coverMediaId: await coverId(pro.cover ?? null, userId),
        tagIds: tags.ids, categoryIds: cats.ids, newTags: tags.create, newCategories: cats.create,
      }, me, { suggestion: id });
      if ('error' in r) return { error: r.error };
      postId = r.postId;
    } else if (sg.kind === 'post_update') {
      const [p] = sg.postId ? await db.select().from(s.posts).where(eq(s.posts.id, sg.postId)).limit(1) : [];
      if (!p || p.status === 'trash') return outdated('المقال لم يعد موجوداً.');
      const terms = await postTerms(p.id);
      const snap = snapshot(p, terms) as Record<string, unknown>;
      const changed = Object.keys(cur).filter((k) => k === 'tags' || k === 'categories' ? !sameSet(snap[k] as string[], cur[k] as string[]) : !sameJson(snap[k], cur[k]));
      if (changed.length) return outdated(`تغيّر المقال بعد الاقتراح (${changed.join('، ')})، فلم يُطبّق حتى لا يضيع تعديل أحد. اطلب اقتراحاً جديداً.`);
      const seo = seoOf(p.seo);
      const map: [string, keyof SeoInput][] = [['seo_title', 'title'], ['meta_description', 'description'], ['focus_keyword', 'focusKeyword'], ['canonical', 'canonical'],
        ['noindex', 'noindex'], ['og_title', 'ogTitle'], ['og_description', 'ogDescription']];
      for (const [k, f] of map) if (k in pro) (seo as Record<string, unknown>)[f] = pro[k] ?? undefined;
      // a new SEO title/description also updates the social copies and the structured data that repeated the old one
      let seoBase: Seo | undefined, schema: unknown;
      if ('seo_title' in pro || 'meta_description' in pro) {
        const base = { title: effectiveTitle(p.title, {}), description: effectiveDescription(p.excerpt, {}) };
        const n = follow(p.seo, p.schema, { title: pro.seo_title || undefined, description: pro.meta_description || undefined }, base);
        seoBase = n.seo;
        if (!('og_title' in pro) && n.seo.ogTitle) seo.ogTitle = n.seo.ogTitle;
        if (!('og_description' in pro) && n.seo.ogDescription) seo.ogDescription = n.seo.ogDescription;
        if (p.schema && !('title' in pro) && !('slug' in pro) && !('content' in pro)) schema = n.schema;
      }
      const tags = 'tags' in pro ? await termIds('tag', pro.tags) : { ids: terms.tags.map((t) => t.id), create: [] };
      const cats = 'categories' in pro ? await termIds('category', pro.categories) : { ids: terms.cats.map((c) => c.id), create: [] };
      const input: PostInput = {
        id: p.id, title: pro.title ?? p.title, slug: pro.slug ?? p.slug,
        status: (pro.status ?? p.status) as PostInput['status'], publishedAt: p.publishedAt,
        content: 'content' in pro ? await publishImages(pro.content, userId) : p.content, excerpt: pro.excerpt ?? p.excerpt, seo,
        coverMediaId: 'cover' in pro ? await coverId(pro.cover, userId) : p.coverMediaId,
        tagIds: tags.ids, categoryIds: cats.ids, newTags: tags.create, newCategories: cats.create, seoBase, ...(schema !== undefined ? { schema } : {}),
      };
      const r = await savePost(input, me, { suggestion: id });
      if ('error' in r) return { error: r.error };
      postId = p.id;
    } else if (sg.kind === 'post_trash') {
      const [p] = sg.postId ? await db.select().from(s.posts).where(eq(s.posts.id, sg.postId)).limit(1) : [];
      if (!p || p.status === 'trash') return outdated('المقال محذوف بالفعل أو لم يعد موجوداً.');
      if (!(await pathExists(pro.redirectTo))) return outdated(`${pro.redirectTo} لم يعد صفحة حية، فلن يُحوَّل إليه.`);
      await trashPosts([p.id], userId, pro.redirectTo, { suggestion: id });
    } else if (sg.kind === 'term') {
      const type = cur.type as 'tag' | 'category', table = type === 'tag' ? s.tags : s.categories;
      if (cur.id) {
        const [t] = await db.select().from(table).where(eq(table.id, cur.id as number)).limit(1);
        if (!t || t.name !== cur.name || t.description !== cur.description) return outdated('تغيّر هذا الوسم/التصنيف بعد الاقتراح.');
        await db.update(table).set({ ...(pro.name ? { name: pro.name } : {}), ...(pro.description !== undefined ? { description: pro.description } : {}) }).where(eq(table.id, t.id));
      } else {
        const sl = slugify(pro.name);
        const [dupe] = await db.select({ id: table.id }).from(table).where(eq(table.slug, sl)).limit(1);
        if (dupe) return outdated('يوجد وسم/تصنيف بهذا الاسم بالفعل.');
        await db.insert(table).values({ slug: sl, name: pro.name, description: pro.description ?? '' });
      }
      revalidateTag(POSTS_TAG); revalidatePath('/المدونة/', 'layout');
    }
  } catch (e) {
    if (e instanceof ImageError) return { error: e.message };
    throw e;
  }
  await done('approved');
  await audit('suggestion.approve', { kind: sg.kind, target: sg.target, postId, publish: opts.publish,
    proposed: Object.fromEntries(Object.entries(pro).map(([k, v]) => [k, k === 'content' ? `(${String(v).length} characters)` : v])) });
  return { ok: 'تمت الموافقة وطُبّق التغيير على الموقع.', postId };
}

export async function pendingCount() {
  return (await db.select({ id: s.seoSuggestions.id }).from(s.seoSuggestions).where(inArray(s.seoSuggestions.status, ['pending']))).length;
}
