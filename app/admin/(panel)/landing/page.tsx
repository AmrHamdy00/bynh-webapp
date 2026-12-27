import { desc, sql } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { publicOrigin, publicUrl } from '@/lib/public-origin';
import { TOOLS } from '@/lib/landing-tools';

export const metadata = { title: 'صفحات الحملات' };
const d = (x: Date) => x.toLocaleDateString('ar-SA-u-nu-latn', { dateStyle: 'medium', timeZone: 'Asia/Riyadh' });

export default async function LandingPages() {
  await requireUser('admin');
  const site = await publicOrigin();
  const rows = await db.select({ id: s.landingPages.id, title: s.landingPages.title, slug: s.landingPages.slug, status: s.landingPages.status,
    tracking: s.landingPages.tracking, updatedAt: s.landingPages.updatedAt,
    views: sql<number>`(select count(*) from events e where e.type = 'pageview' and e.path = '/' || ${s.landingPages.slug} || '/' and e.at > now() - interval '30 days')::int` })
    .from(s.landingPages).orderBy(desc(s.landingPages.updatedAt));
  return (
    <>
      <div className="top"><h1>صفحات الحملات</h1><div className="acts"><a className="btn btn-p" href="/admin/landing/new/">صفحة جديدة</a></div></div>
      <p className="muted small" style={{ marginBottom: 14 }}>صفحات مستقلة لحملات التواصل الاجتماعي بكود HTML خاص بها وأدوات التتبع، بدون تصميم الموقع.</p>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>العنوان</th><th>الرابط</th><th>الحالة</th><th>التتبع</th><th>آخر تعديل</th><th>زيارات 30 يوماً</th></tr></thead>
        <tbody>{rows.length ? rows.map((r) => (
          <tr key={r.id}>
            <td className="t"><a href={`/admin/landing/${r.id}/`}>{r.title}</a></td>
            <td className="small">{r.status === 'published' ? <a href={publicUrl(site, `/${r.slug}/`)} target="_blank" rel="noopener">/{r.slug}/</a> : `/${r.slug}/`}</td>
            <td><span className={`badge ${r.status === 'published' ? 'pub' : 'draft'}`}>{r.status === 'published' ? 'منشورة' : 'مسودة'}</span></td>
            <td className="small muted">{TOOLS.filter((t) => r.tracking[t.key]).map((t) => t.label.replace(/ \(.*/, '')).join('، ') || '—'}</td>
            <td className="small">{d(r.updatedAt)}</td><td className="num">{r.views}</td>
          </tr>)) : <tr><td colSpan={6} className="empty">لا توجد صفحات بعد.</td></tr>}</tbody>
      </table></div>
    </>
  );
}
