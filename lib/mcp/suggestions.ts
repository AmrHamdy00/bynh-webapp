import 'server-only';
import { revalidatePath, revalidateTag } from 'next/cache';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import type { Seo } from '@/lib/db/schema';
import { cleanText } from '@/lib/sanitize';
import { PAGES, PAGES_TAG } from '@/lib/seo';
import { POSTS_TAG } from '@/lib/posts';
import { invalidateRedirects, redirectMap } from '@/lib/redirects';
import { effectiveTitle, effectiveDescription } from './seo-check';

/**
 * SEO changes proposed by AI agents. An agent can only *suggest*; an editor approves or rejects each one in the
 * dashboard (/admin/suggestions/). Approving applies it exactly like a manual edit (revision, audit log, cache refresh).
 * Each suggestion keeps a snapshot of what was live when it was made: if a person changed that in the meantime, the
 * suggestion is marked outdated instead of overwriting their work.
 * Agents cannot touch addresses (slugs), canonicals, robots/noindex or article text: those stay human decisions.
 */
export type Kind = 'post_seo' | 'page_seo' | 'redirect';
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

export async function suggestPageSeo(tokenId: number, pathIn: string, input: { title?: string; description?: string }, reason: string): Promise<Result> {
  const path = normPath(pathIn);
  if (!(path in PAGES)) return { ok: false, error: `Not one of the site's pages. Pages: ${Object.keys(PAGES).join(', ')}` };
  const [row] = await db.select().from(s.pageSeo).where(eq(s.pageSeo.path, path)).limit(1);
  const seo: Seo = row?.seo || {};
  const proposed = { title: clean(input.title, 120), description: clean(input.description, 300) };
  if (!proposed.title && !proposed.description) return { ok: false, error: 'Give a new seo_title and/or meta_description.' };
  const page = PAGES[path as keyof typeof PAGES];
  await supersede('page_seo', path);
  const [ins] = await db.insert(s.seoSuggestions).values({
    kind: 'page_seo', target: path, tokenId, reason: cleanText(reason, 1000),
    current: { title: seo.title ?? null, description: seo.description ?? null, shownTitle: seo.title || page.title, shownDescription: seo.description || page.description },
    proposed: Object.fromEntries(Object.entries(proposed).filter(([, v]) => v)),
  }).returning({ id: s.seoSuggestions.id });
  return { ok: true, id: ins.id };
}

/** Where a path ends up on this site: a live article, a page, the blog, or nothing. */
export async function pathExists(path: string) {
  if (path === '/' || path in PAGES || path === BLOG || /^\/المدونة\/page\/\d+\/$/.test(path)) return true;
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

export async function decideSuggestion(id: number, userId: number, approve: boolean): Promise<{ ok?: string; error?: string }> {
  const [sg] = await db.select().from(s.seoSuggestions).where(eq(s.seoSuggestions.id, id)).limit(1);
  if (!sg || sg.status !== 'pending') return { error: 'This suggestion was already handled.' };
  const done = (status: 'approved' | 'rejected' | 'outdated') =>
    db.update(s.seoSuggestions).set({ status, decidedBy: userId, decidedAt: new Date() }).where(eq(s.seoSuggestions.id, id));
  const audit = (action: string, data: unknown) => db.insert(s.auditLog).values({ userId, action, entity: 'suggestion', entityId: String(id), data: data as never });

  if (!approve) { await done('rejected'); await audit('suggestion.reject', { kind: sg.kind, target: sg.target }); return { ok: 'تم الرفض.' }; }
  const cur = sg.current as Record<string, unknown>, pro = sg.proposed as { title?: string; description?: string; to?: string; code?: number };

  if (sg.kind === 'post_seo') {
    const [p] = sg.postId ? await db.select().from(s.posts).where(eq(s.posts.id, sg.postId)).limit(1) : [];
    if (!p) { await done('outdated'); return { error: 'المقال لم يعد موجوداً.' }; }
    if (!same(p.seo.title, cur.title) || !same(p.seo.description, cur.description)) { await done('outdated'); return { error: 'تغيّر سيو المقال بعد الاقتراح، فلم يُطبّق. اطلب اقتراحاً جديداً.' }; }
    const base = { title: effectiveTitle(p.title, {}), description: effectiveDescription(p.excerpt, {}) };
    const n = follow(p.seo, p.schema, pro, base);
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.update(s.posts).set({ seo: n.seo, schema: n.schema as never, modifiedAt: now }).where(eq(s.posts.id, p.id));
      await tx.insert(s.postRevisions).values({ postId: p.id, title: p.title, content: p.content, excerpt: p.excerpt, seo: n.seo, userId, at: now });
    });
    revalidateTag(POSTS_TAG); revalidatePath(`/${p.slug}/`);
  } else if (sg.kind === 'page_seo') {
    const [row] = await db.select().from(s.pageSeo).where(eq(s.pageSeo.path, sg.target)).limit(1);
    const seo: Seo = row?.seo || {};
    if (!same(seo.title, cur.title) || !same(seo.description, cur.description)) { await done('outdated'); return { error: 'تغيّر سيو الصفحة بعد الاقتراح، فلم يُطبّق.' }; }
    const page = PAGES[sg.target as keyof typeof PAGES];
    const n = follow(seo, row?.schema ?? null, pro, { title: page.title, description: page.description });
    await db.insert(s.pageSeo).values({ path: sg.target, name: row?.name || sg.target, seo: n.seo, schema: n.schema as never, modifiedAt: new Date() })
      .onConflictDoUpdate({ target: s.pageSeo.path, set: { seo: n.seo, schema: n.schema as never, modifiedAt: new Date() } });
    revalidateTag(PAGES_TAG); revalidatePath(sg.target);
  } else {
    const [r] = await db.select().from(s.redirects).where(eq(s.redirects.fromPath, sg.target)).limit(1);
    if (!same(r?.toPath, cur.to)) { await done('outdated'); return { error: 'تغيّر هذا التحويل بعد الاقتراح، فلم يُطبّق.' }; }
    if (await pathExists(sg.target)) { await done('outdated'); return { error: 'أصبح هذا الرابط صفحة حية، فلن يُحوَّل.' }; }
    await db.insert(s.redirects).values({ fromPath: sg.target, toPath: pro.to!, code: 301, note: `AI suggestion #${id}` })
      .onConflictDoUpdate({ target: s.redirects.fromPath, set: { toPath: pro.to!, code: 301 } });
    invalidateRedirects();
  }
  await done('approved');
  await audit('suggestion.approve', { kind: sg.kind, target: sg.target, proposed: pro });
  return { ok: 'تمت الموافقة وطُبّق التغيير على الموقع.' };
}

export async function pendingCount() {
  return (await db.select({ id: s.seoSuggestions.id }).from(s.seoSuggestions).where(inArray(s.seoSuggestions.status, ['pending']))).length;
}
