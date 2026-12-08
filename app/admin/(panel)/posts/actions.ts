'use server';
/**
 * Post create/update/trash from the dashboard's editor. The writing itself (validation → sanitizing → revision →
 * automatic 301 when a live address changes → cache refresh) is in lib/post-write.ts, shared with approved AI suggestions.
 */
import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { requireUser, audit } from '@/lib/auth/session';
import { cleanText } from '@/lib/sanitize';
import { invalidateRedirects } from '@/lib/redirects';
import { savePost, trashPosts, type PostStatus } from '@/lib/post-write';
import type { FormState } from '../../auth-actions';

export async function savePostAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser('author');
  const id = Number(form.get('id')) || null;
  const when = String(form.get('publishedAt') || '');
  const r = await savePost({
    id,
    title: String(form.get('title') ?? ''),
    slug: String(form.get('slug') ?? ''),
    status: String(form.get('status')) as PostStatus,
    publishedAt: when ? new Date(when + (when.length <= 16 ? ':00+03:00' : '')) : null,   // input is Riyadh time
    minutePrecision: true,
    content: String(form.get('content') || ''),
    excerpt: String(form.get('excerpt') ?? ''),
    seo: {
      title: String(form.get('seoTitle') ?? ''), description: String(form.get('seoDescription') ?? ''), canonical: String(form.get('seoCanonical') ?? ''),
      noindex: !!form.get('noindex'), ogTitle: String(form.get('ogTitle') ?? ''), ogDescription: String(form.get('ogDescription') ?? ''),
      focusKeyword: String(form.get('focusKeyword') ?? ''),
    },
    coverMediaId: Number(form.get('coverMediaId')) || null,
    tagIds: form.getAll('tags').map(Number).filter(Boolean),
    categoryIds: form.getAll('categories').map(Number).filter(Boolean),
    newTags: [cleanText(form.get('newTag'), 60)].filter(Boolean),
  }, me);
  if ('error' in r) return { error: r.error };
  return { ok: r.ok, go: id ? undefined : `/admin/posts/${r.postId}/` };
}

/** Moves posts to trash. A live post's address then 301s to the blog so its links and rankings aren't wasted. */
export async function trashPostsAction(form: FormData) {
  const me = await requireUser('editor');
  await trashPosts(form.getAll('id').map(Number).filter(Boolean), me.id);
}

export async function restorePostAction(form: FormData) {
  const me = await requireUser('editor');
  const id = Number(form.get('id'));
  const [p] = await db.update(s.posts).set({ status: 'draft' }).where(eq(s.posts.id, id)).returning({ slug: s.posts.slug });
  if (p) await db.delete(s.redirects).where(and(eq(s.redirects.fromPath, `/${p.slug}/`), eq(s.redirects.note, 'مقال محذوف')));   // the redirect trashing added
  await audit(me.id, 'post.restore', { entity: 'post', entityId: id });
  invalidateRedirects();
  revalidatePath('/admin/posts/');
}
