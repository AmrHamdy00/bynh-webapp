import 'server-only';
/**
 * Creating, updating and trashing articles: the one place that writes posts, used by the dashboard's editor
 * (app/admin/(panel)/posts/actions.ts) and by approved AI suggestions (lib/mcp/suggestions.ts), so both behave the
 * same: validation → sanitizing → revision → automatic 301 when a live address changes → cache refresh.
 */
import { revalidatePath, revalidateTag } from 'next/cache';
import { and, eq, ne, inArray } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { audit, can, type Role } from '@/lib/auth/session';
import { sanitizePostHtml, cleanText, slugify } from '@/lib/sanitize';
import { readingMinutes } from '@/lib/content';
import { POSTS_TAG } from '@/lib/posts';
import { invalidateRedirects } from '@/lib/redirects';
import type { Seo } from '@/lib/db/schema';

export const RESERVED = new Set(['admin', 'api', 'wp-content', 'feed', 'tag', 'category', 'author', 'المدونة', 'about-us', 'contact-us', 'privacy-policy',
  'terms-and-conditions', 'service-provider-agreement', 'استشارات-قانونية', 'خدمات-قانونية', 'طلب-تسجيل-محامي', 'الأسئلة-الشائعة', 'التسجيل', 'img', 'assets', 'oauth', '_next', 'preview-draft', 'landing-page', 'landing-preview']);

export type PostStatus = 'draft' | 'published' | 'scheduled';
export type SeoInput = { title?: string; description?: string; canonical?: string; noindex?: boolean; ogTitle?: string; ogDescription?: string; focusKeyword?: string };
export type PostInput = {
  id?: number | null;
  title: string;
  slug?: string;
  status: PostStatus;
  /** null: keep the stored date (or now, when publishing for the first time) */
  publishedAt: Date | null;
  /** the dashboard's date field has minute precision: same minute as stored → keep the exact stored time */
  minutePrecision?: boolean;
  content: string;
  excerpt: string;
  seo: SeoInput;
  coverMediaId: number | null;
  tagIds: number[];
  categoryIds: number[];
  /** tag / category names to attach, created when missing (an existing one keeps its name) */
  newTags?: string[];
  newCategories?: string[];
  /** structured data to store instead of the automatic choice (used when an approved SEO change rewrites the JSON-LD) */
  schema?: unknown;
  /** SEO fields to start from instead of the stored ones (an approved title change also updating the social copies) */
  seoBase?: Seo;
};
export type Actor = { id: number; role: Role };
export type SaveResult = { error: string } | { ok: string; postId: number; slug: string; created: boolean };

export function refreshPublic(...slugs: string[]) {
  revalidateTag(POSTS_TAG);
  revalidatePath('/');
  revalidatePath('/المدونة/', 'layout');
  for (const sl of slugs) if (sl) revalidatePath(`/${sl}/`);
}

export async function savePost(input: PostInput, me: Actor, auditData: Record<string, unknown> = {}): Promise<SaveResult> {
  const id = input.id || null;
  const title = cleanText(input.title, 200);
  if (!title) return { error: 'العنوان مطلوب.' };
  const slug = slugify(cleanText(input.slug, 200) || title);
  if (!slug || RESERVED.has(slug)) return { error: 'الرابط غير صالح أو محجوز.' };
  const status: PostStatus = ['draft', 'published', 'scheduled'].includes(input.status) ? input.status : 'draft';
  if (status !== 'draft' && !can(me, 'editor')) return { error: 'النشر متاح للمحرر أو المدير. احفظ كمسودة للمراجعة.' };
  let publishedAt = input.publishedAt;
  if (publishedAt && isNaN(+publishedAt)) return { error: 'تاريخ النشر غير صالح.' };
  if (status === 'scheduled' && (!publishedAt || publishedAt <= new Date())) return { error: 'اختر وقتاً مستقبلياً للجدولة.' };

  const rawContent = String(input.content || '').replace(/\r\n?/g, '\n').slice(0, 2_000_000); // browsers send CRLF
  const excerpt = cleanText(input.excerpt, 600);
  const seoForm: Seo = {
    title: cleanText(input.seo.title, 200) || undefined,
    description: cleanText(input.seo.description, 400) || undefined,
    canonical: cleanText(input.seo.canonical, 500) || undefined,
    robots: input.seo.noindex ? 'noindex, follow' : undefined,
    ogTitle: cleanText(input.seo.ogTitle, 200) || undefined,
    ogDescription: cleanText(input.seo.ogDescription, 400) || undefined,
    focusKeyword: cleanText(input.seo.focusKeyword, 100) || undefined,
  };
  const coverMediaId = input.coverMediaId || null;
  const tagIds = input.tagIds.filter(Boolean);
  const categoryIds = input.categoryIds.filter(Boolean);
  const newTags = (input.newTags || []).map((t) => cleanText(t, 60)).filter(Boolean);
  const newCategories = (input.newCategories || []).map((t) => cleanText(t, 60)).filter(Boolean);

  const [clash] = await db.select({ id: s.posts.id }).from(s.posts).where(id ? and(eq(s.posts.slug, slug), ne(s.posts.id, id)) : eq(s.posts.slug, slug));
  if (clash) return { error: 'يوجد مقال آخر بنفس الرابط.' };
  const [landing] = await db.select({ id: s.landingPages.id }).from(s.landingPages).where(eq(s.landingPages.slug, slug));
  if (landing) return { error: 'توجد صفحة حملة بنفس الرابط.' };

  let old: typeof s.posts.$inferSelect | undefined;
  if (id) {
    [old] = await db.select().from(s.posts).where(eq(s.posts.id, id));
    if (!old) return { error: 'المقال غير موجود.' };
    if (!can(me, 'editor') && (old.authorId !== me.id || old.status !== 'draft')) return { error: 'لا تملك صلاحية تعديل هذا المقال.' };
  }

  // body not edited → keep the stored HTML byte-for-byte; anything edited is sanitized
  const content = old && rawContent === old.content ? old.content : sanitizePostHtml(rawContent);

  // publishing keeps the original date of an existing post (changing it would look like new content to Google)
  // fields the form doesn't show (imported OG image, Twitter fields, full robots string) are kept
  const storedSeo: Seo = old?.seo || {};
  const prevSeo: Seo = input.seoBase || storedSeo;
  const seo: Seo = Object.fromEntries(Object.entries({
    ...prevSeo, ...seoForm,
    robots: seoForm.robots ?? (prevSeo.robots && !prevSeo.robots.includes('noindex') ? prevSeo.robots : undefined),
  }).filter(([, v]) => v !== undefined && v !== '')) as Seo;
  if (seo.canonical && !/^(\/|https:\/\/)/.test(seo.canonical)) return { error: 'الرابط القانوني يجب أن يبدأ بـ / أو https://' };

  if (input.minutePrecision && old?.publishedAt && publishedAt && Math.floor(+old.publishedAt / 60000) === Math.floor(+publishedAt / 60000)) publishedAt = old.publishedAt;
  if (status === 'published') {
    const now = new Date();
    publishedAt = publishedAt && publishedAt <= now ? publishedAt : old?.publishedAt && old.publishedAt <= now ? old.publishedAt : now;
  }

  const finalPublished = status === 'draft' ? old?.publishedAt ?? null : publishedAt;
  // nothing changed → keep modified date and the imported JSON-LD exactly as they are
  const norm = (o: Seo) => JSON.stringify(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? cleanText(v, 500) : v]).sort());
  const unchanged = !!old && old.content === content && cleanText(old.title, 200) === title && old.slug === slug && cleanText(old.excerpt, 600) === excerpt
    && old.status === status && old.coverMediaId === coverMediaId && +(old.publishedAt ?? 0) === +(finalPublished ?? 0)
    && norm(storedSeo) === norm(seo) && input.schema === undefined;
  const modifiedAt = unchanged ? old!.modifiedAt : new Date();
  // the imported Yoast graph is kept while the article text/title/address are the same (dates refreshed);
  // after a real edit it is generated from the current data in the same shape
  const keepSchema = !!old?.schema && old.content === content && cleanText(old.title, 200) === title && old.slug === slug;
  const baseSchema = input.schema !== undefined ? input.schema : keepSchema ? old!.schema : null;
  const values = {
    title: unchanged ? old!.title : title, slug, status, content, excerpt: unchanged ? old!.excerpt : excerpt, seo: unchanged ? old!.seo : seo, coverMediaId, publishedAt: finalPublished,
    readingMinutes: unchanged ? old!.readingMinutes : readingMinutes(content), modifiedAt,
    schema: baseSchema ? JSON.parse(JSON.stringify(baseSchema).replace(/"dateModified":"[^"]*"/g, `"dateModified":"${modifiedAt.toISOString().replace(/\.\d{3}Z$/, '+00:00')}"`)) : null,
  };

  const postId = await db.transaction(async (tx) => {
    let pid = id;
    if (pid) await tx.update(s.posts).set(values).where(eq(s.posts.id, pid));
    else pid = (await tx.insert(s.posts).values({ ...values, authorId: me.id, authorName: 'فريق بينه' }).returning({ id: s.posts.id }))[0].id;
    for (const name of newTags) {
      const tslug = slugify(name);
      if (!tslug) continue;
      const [t] = await tx.insert(s.tags).values({ slug: tslug, name })
        // an existing tag keeps its name (no-op update, so its id comes back): an author can't rename a public tag
        .onConflictDoUpdate({ target: s.tags.slug, set: { slug: tslug } }).returning({ id: s.tags.id });
      tagIds.push(t.id);
    }
    for (const name of newCategories) {
      const cslug = slugify(name);
      if (!cslug) continue;
      const [c] = await tx.insert(s.categories).values({ slug: cslug, name })
        .onConflictDoUpdate({ target: s.categories.slug, set: { slug: cslug } }).returning({ id: s.categories.id });
      categoryIds.push(c.id);
    }
    await tx.delete(s.postTags).where(eq(s.postTags.postId, pid));
    if (tagIds.length) await tx.insert(s.postTags).values([...new Set(tagIds)].map((tagId) => ({ postId: pid!, tagId }))).onConflictDoNothing();
    await tx.delete(s.postCategories).where(eq(s.postCategories.postId, pid));
    if (categoryIds.length) await tx.insert(s.postCategories).values([...new Set(categoryIds)].map((categoryId) => ({ postId: pid!, categoryId }))).onConflictDoNothing();
    await tx.insert(s.postRevisions).values({ postId: pid, title, content, excerpt, seo, userId: me.id });
    // address changed on a live post → permanent redirect from the old address (and re-point older redirects)
    if (old && old.slug !== slug && old.status !== 'draft') {
      const from = `/${old.slug}/`, to = `/${slug}/`;
      await tx.insert(s.redirects).values({ fromPath: from, toPath: to, code: 301, note: 'تغيير رابط مقال' })
        .onConflictDoUpdate({ target: s.redirects.fromPath, set: { toPath: to, code: 301 } });
      await tx.update(s.redirects).set({ toPath: to }).where(eq(s.redirects.toPath, from));
      await tx.delete(s.redirects).where(eq(s.redirects.fromPath, to)); // the new address must not redirect away
    }
    return pid!;
  });

  await audit(me.id, id ? 'post.update' : 'post.create', { entity: 'post', entityId: postId, data: { status, slug, ...auditData } });
  invalidateRedirects();
  refreshPublic(slug, old?.slug ?? '');
  revalidatePath('/admin/posts/');
  return { ok: status === 'published' ? 'تم الحفظ والنشر.' : status === 'scheduled' ? 'تمت الجدولة.' : 'تم حفظ المسودة.', postId, slug, created: !id };
}

/** Moves posts to trash. A live post's address then 301s to `to` (the blog by default) so its links and rankings aren't wasted. */
export async function trashPosts(ids: number[], userId: number, to = '/المدونة/', auditData: Record<string, unknown> = {}) {
  if (!ids.length) return [];
  const rows = await db.select({ id: s.posts.id, slug: s.posts.slug, status: s.posts.status }).from(s.posts).where(inArray(s.posts.id, ids));
  await db.update(s.posts).set({ status: 'trash', modifiedAt: new Date() }).where(inArray(s.posts.id, ids));
  for (const r of rows) if (r.status !== 'draft')
    await db.insert(s.redirects).values({ fromPath: `/${r.slug}/`, toPath: to, code: 301, note: 'مقال محذوف' }).onConflictDoNothing();
  await audit(userId, 'post.trash', { entity: 'post', entityId: ids.join(','), data: { slugs: rows.map((r) => r.slug), ...auditData } });
  invalidateRedirects();
  refreshPublic(...rows.map((r) => r.slug));
  revalidatePath('/admin/posts/');
  return rows;
}
