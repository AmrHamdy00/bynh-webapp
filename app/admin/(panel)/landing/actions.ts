'use server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { and, eq, ne } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { requireUser, audit } from '@/lib/auth/session';
import { cleanText, slugify } from '@/lib/sanitize';
import { invalidateRedirects } from '@/lib/redirects';
import { RESERVED } from '@/lib/post-write';
import { POSTS_TAG } from '@/lib/posts';
import { looksEmpty } from '@/lib/landing';
import { invalidateLanding } from '@/lib/landing-map';
import { TOOLS } from '@/lib/landing-tools';
import type { Tracking } from '@/lib/db/schema';
import type { FormState } from '../../auth-actions';

const MAX = 3 * 1024 * 1024;
const code = (v: FormDataEntryValue | null) => String(v ?? '').replace(/\r\n?/g, '\n').replaceAll('\0', '');
const refresh = () => { invalidateLanding(); invalidateRedirects(); revalidateTag(POSTS_TAG); revalidatePath('/admin/landing/'); };   // the tag refreshes the sitemap

/** Creates or updates a campaign page. Its HTML is stored as written (scripts included): admins only. */
export async function saveLandingAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser('admin');
  const id = Number(form.get('id')) || null;
  const title = cleanText(form.get('title'), 200);
  if (!title) return { error: 'العنوان مطلوب.' };
  const slug = slugify(cleanText(form.get('slug'), 200));
  if (!slug || RESERVED.has(slug)) return { error: 'الرابط غير صالح أو محجوز لصفحة في الموقع.' };
  const status = form.get('status') === 'published' ? 'published' as const : 'draft' as const;
  const html = code(form.get('html')), headCode = code(form.get('headCode')), bodyCode = code(form.get('bodyCode'));
  if (Buffer.byteLength(html + headCode + bodyCode) > MAX) return { error: 'المحتوى أكبر من 3 ميجابايت. ارفع الصور إلى مكتبة الوسائط بدلاً من تضمينها داخل الكود.' };
  if (status === 'published' && looksEmpty(html)) return { error: 'لا يمكن نشر صفحة فارغة.' };
  const tracking: Tracking = {};
  for (const t of TOOLS) {
    const v = String(form.get(`t_${t.key}`) ?? '').trim();
    if (!v) continue;
    if (!t.re.test(v)) return { error: `معرّف ${t.label} غير صحيح. الشكل المتوقع: ${t.hint}` };
    tracking[t.key] = v;
  }
  const ogImage = cleanText(form.get('ogImage'), 500);
  if (ogImage && !/^(\/(?![/\\])|https:\/\/)/.test(ogImage)) return { error: 'رابط صورة المشاركة يجب أن يبدأ بـ / أو https://' };

  const [post] = await db.select({ id: s.posts.id }).from(s.posts).where(eq(s.posts.slug, slug));
  if (post) return { error: 'يوجد مقال بنفس الرابط.' };
  const [clash] = await db.select({ id: s.landingPages.id }).from(s.landingPages).where(and(eq(s.landingPages.slug, slug), id ? ne(s.landingPages.id, id) : undefined));
  if (clash) return { error: 'توجد صفحة حملة أخرى بنفس الرابط.' };
  const [old] = id ? await db.select({ slug: s.landingPages.slug, status: s.landingPages.status }).from(s.landingPages).where(eq(s.landingPages.id, id)) : [];
  if (id && !old) return { error: 'الصفحة غير موجودة.' };
  const [redirect] = await db.select({ to: s.redirects.toPath }).from(s.redirects).where(eq(s.redirects.fromPath, `/${slug}/`));
  if (redirect && redirect.to !== `/${old?.slug}/`) return { error: `هذا الرابط محوّل إلى ${redirect.to || '(محذوف 410)'}. احذف التحويل من صفحة «التحويلات» أولاً.` };

  const values = { title, slug, status, html, headCode, bodyCode, tracking, ogImage, description: cleanText(form.get('description'), 400),
    indexable: !!form.get('indexable'), updatedBy: me.id, updatedAt: new Date() };
  const pageId = await db.transaction(async (tx) => {
    // back to one of its earlier addresses: the page answers there itself again
    if (redirect) await tx.delete(s.redirects).where(eq(s.redirects.fromPath, `/${slug}/`));
    if (!id) return (await tx.insert(s.landingPages).values(values).returning({ id: s.landingPages.id }))[0].id;
    await tx.update(s.landingPages).set(values).where(eq(s.landingPages.id, id));
    // a published page moved: running ads still point at the old address
    if (old!.slug !== slug && old!.status === 'published') {
      const from = `/${old!.slug}/`, to = `/${slug}/`;
      await tx.update(s.redirects).set({ toPath: to }).where(eq(s.redirects.toPath, from));
      await tx.insert(s.redirects).values({ fromPath: from, toPath: to, code: 301, note: 'تغيير رابط صفحة حملة' })
        .onConflictDoUpdate({ target: s.redirects.fromPath, set: { toPath: to, code: 301 } });
    }
    return id;
  });
  await audit(me.id, id ? 'landing.update' : 'landing.create', { entity: 'landing', entityId: pageId, data: { slug, status, tracking } });
  refresh();
  revalidatePath(`/admin/landing/${pageId}/`);
  return { ok: status === 'published' ? 'تم الحفظ والنشر. قد يستغرق ظهور التعديل للزوار دقيقة.' : 'تم حفظ المسودة.', go: id ? undefined : `/admin/landing/${pageId}/` };
}

export async function deleteLandingAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser('admin');
  const id = Number(form.get('id'));
  const [r] = await db.delete(s.landingPages).where(and(eq(s.landingPages.id, id), eq(s.landingPages.status, 'draft'))).returning({ slug: s.landingPages.slug });
  if (!r) return { error: 'ألغِ نشر الصفحة (مسودة) قبل حذفها.' };
  await audit(me.id, 'landing.delete', { entity: 'landing', entityId: id, data: r });
  // no refresh: a draft isn't public, and refreshing would turn this page into a 404 before the browser leaves it
  return { ok: 'تم الحذف.', go: '/admin/landing/' };
}
