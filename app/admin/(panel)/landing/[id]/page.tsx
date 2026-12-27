import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { publicOrigin, publicUrl } from '@/lib/public-origin';
import { previewToken } from '@/lib/preview';
import { ActionForm, Submit } from '../../../ui';
import { deleteLandingAction } from '../actions';
import LandingForm, { type LandingInput } from '../LandingForm';

export const metadata = { title: 'صفحة حملة' };
const EMPTY: LandingInput = { id: null, slug: '', title: '', status: 'draft', html: '', headCode: '', bodyCode: '', tracking: {}, description: '', ogImage: '', indexable: false };

/** /admin/landing/new/ and /admin/landing/<id>/ */
export default async function EditLanding({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('admin');
  const { id } = await params;
  const site = await publicOrigin();
  let page: LandingInput = EMPTY;
  if (id !== 'new') {
    const [r] = /^\d{1,9}$/.test(id) ? await db.select().from(s.landingPages).where(eq(s.landingPages.id, Number(id))) : [];
    if (!r) notFound();
    page = { id: r.id, slug: r.slug, title: r.title, status: r.status, html: r.html, headCode: r.headCode, bodyCode: r.bodyCode, tracking: r.tracking,
      description: r.description, ogImage: r.ogImage, indexable: r.indexable };
  }
  return (
    <>
      <div className="top"><h1>{page.id ? 'تحرير صفحة حملة' : 'صفحة حملة جديدة'}</h1><div className="acts"><a className="btn btn-s" href="/admin/landing/">كل الصفحات</a></div></div>
      <LandingForm page={page} site={site}
        previewUrl={page.id ? `${site}/landing-preview/${page.id}/?t=${previewToken(`landing-${page.id}`)}` : null}
        liveUrl={page.status === 'published' ? publicUrl(site, `/${page.slug}/`) : null} />
      {page.id && page.status === 'draft' && (
        <section className="card" style={{ marginTop: 14 }}><ActionForm action={deleteLandingAction} confirm="حذف الصفحة نهائياً؟ لا يمكن التراجع."><input type="hidden" name="id" value={page.id} />
          <Submit className="btn btn-d btn-sm">حذف الصفحة نهائياً</Submit></ActionForm></section>)}
    </>
  );
}
