import { publicOrigin, publicUrl } from '@/lib/public-origin';
import { desc, eq, inArray } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { sanitizePostHtml } from '@/lib/sanitize';
import { blocks, diffBlocks } from '@/lib/mcp/diff';
import { REVIEW } from '@/lib/mcp/uploads';
import { Decide } from './Decide';

export const metadata = { title: 'اقتراحات الذكاء الاصطناعي' };
const KIND = {
  post_seo: 'سيو مقال', page_seo: 'سيو صفحة', redirect: 'تحويل', redirect_remove: 'حذف تحويل',
  post_create: 'مقال جديد', post_update: 'تعديل مقال', post_trash: 'حذف مقال', term: 'وسم / تصنيف',
} as const;
type Kind = keyof typeof KIND;
const STATUS = { pending: 'بانتظار المراجعة', approved: 'طُبّق', rejected: 'رُفض', outdated: 'قديم (تغيّر الأصل)' } as const;
type V = Record<string, unknown>;
const str = (v: unknown) => (v == null || v === '' ? '—' : Array.isArray(v) ? (v.length ? v.join('، ') : '—') : typeof v === 'boolean' ? (v ? 'نعم' : 'لا') : String(v));
const len = (v: unknown) => (typeof v === 'string' && v ? <span className="muted small num"> ({v.length} حرفاً)</span> : null);
const STATE = { published: 'منشور', draft: 'مسودة', scheduled: 'مجدول', trash: 'محذوف' } as Record<string, string>;
const FIELD: Record<string, string> = {
  title: 'عنوان المقال', slug: 'الرابط', excerpt: 'المقتطف', seo_title: 'عنوان السيو', meta_description: 'وصف السيو', focus_keyword: 'الكلمة المفتاحية',
  canonical: 'الرابط القانوني', noindex: 'إخفاء من جوجل (noindex)', og_title: 'عنوان المشاركة', og_description: 'وصف المشاركة', tags: 'الوسوم', categories: 'التصنيفات',
  status: 'الحالة', cover: 'صورة الغلاف',
};

type Cover = { upload: number } | { media: number; path?: string } | null | undefined;
function CoverImg({ c, media }: { c: Cover; media: Map<number, string> }) {
  if (!c) return <span className="muted">بدون صورة</span>;
  const src = 'upload' in c ? REVIEW(c.upload) : media.get(c.media) || c.path;
  return src ? <img className="ai-cover" src={src} alt="" /> : <span className="muted">صورة #{'media' in c ? c.media : ''}</span>;
}

function Preview({ html }: { html: string }) {
  return <details className="ai-more"><summary>معاينة المقال كاملاً</summary><div className="ai-preview" dir="rtl" dangerouslySetInnerHTML={{ __html: sanitizePostHtml(html) }} /></details>;
}

function TextDiff({ before, after }: { before: string; after: string }) {
  const parts = diffBlocks(blocks(before), blocks(after));
  const adds = parts.filter((p) => p.op === 'add').length, dels = parts.filter((p) => p.op === 'del').length;
  const out: React.ReactNode[] = [];
  let run = 0;
  const flush = (k: string) => { if (run) out.push(<div key={k} className="same">… {run} فقرة بدون تغيير</div>); run = 0; };
  parts.forEach((p, i) => { if (p.op === 'same') run++; else { flush(`s${i}`); out.push(<div key={i} className={p.op}>{p.text}</div>); } });
  flush('end');
  return (
    <details className="ai-more" open><summary>تغييرات النص: {adds} مضافة، {dels} محذوفة</summary><div className="ai-diff" dir="rtl">{out}</div></details>
  );
}

function Compare({ kind, cur, pro, live, media }: { kind: Kind; cur: V; pro: V; live?: { content: string }; media: Map<number, string> }) {
  if (kind === 'redirect') return (
    <table className="tbl"><tbody>
      <tr><th style={{ width: 120 }}>الآن</th><td className="t">{cur.to ? `يحوّل إلى ${cur.to}` : 'لا يوجد تحويل (صفحة غير موجودة 404)'}</td></tr>
      <tr><th>المقترح</th><td className="t"><b>301 ← {str(pro.to)}</b></td></tr>
    </tbody></table>);
  if (kind === 'redirect_remove') return (
    <table className="tbl"><tbody>
      <tr><th style={{ width: 120 }}>الآن</th><td className="t">يحوّل إلى {str(cur.to)} ({str(cur.code)}) · استُخدم {str(cur.hits)} مرة</td></tr>
      <tr><th>المقترح</th><td><b>حذف التحويل</b>{!cur.fromIsLive && <span className="muted small"> — الرابط القديم سيعرض صفحة غير موجودة (404) بعد الحذف</span>}</td></tr>
    </tbody></table>);
  if (kind === 'post_trash') return (
    <table className="tbl"><tbody>
      <tr><th style={{ width: 120 }}>المقال</th><td>{str(cur.title)} ({STATE[String(cur.status)] || str(cur.status)})</td></tr>
      <tr><th>المقترح</th><td><b>نقله إلى المحذوفات</b> وتحويل رابطه (301) إلى <span className="t">{str(pro.redirectTo)}</span>. يمكن استرجاعه لاحقاً من المقالات.</td></tr>
    </tbody></table>);
  if (kind === 'term') return (
    <table className="tbl"><tbody>
      <tr><th style={{ width: 120 }}>النوع</th><td>{cur.type === 'tag' ? 'وسم' : 'تصنيف'} · {cur.id ? `تعديل «${str(cur.name)}»` : 'جديد'}</td></tr>
      {'name' in pro && <tr><th>الاسم</th><td>{cur.id ? <>{str(cur.name)} ← </> : null}<b>{str(pro.name)}</b></td></tr>}
      {'description' in pro && <tr><th>الوصف</th><td>{cur.id ? <div className="muted">{str(cur.description)}</div> : null}<b>{str(pro.description)}</b></td></tr>}
    </tbody></table>);
  if (kind === 'post_create') {
    const seo = (pro.seo || {}) as V;
    return (<>
      <table className="tbl"><tbody>
        <tr><th style={{ width: 140 }}>العنوان</th><td><b>{str(pro.title)}</b></td></tr>
        <tr><th>الرابط</th><td className="t">/{str(pro.slug)}/</td></tr>
        <tr><th>عنوان السيو</th><td>{str(seo.title)}{len(seo.title)}</td></tr>
        <tr><th>وصف السيو</th><td>{str(seo.description)}{len(seo.description)}</td></tr>
        {!!seo.focusKeyword && <tr><th>الكلمة المفتاحية</th><td>{str(seo.focusKeyword)}</td></tr>}
        {!!pro.excerpt && <tr><th>المقتطف</th><td>{str(pro.excerpt)}</td></tr>}
        <tr><th>الوسوم</th><td>{str(pro.tags)}</td></tr>
        <tr><th>التصنيفات</th><td>{str(pro.categories)}</td></tr>
        <tr><th>صورة الغلاف</th><td><CoverImg c={pro.cover as Cover} media={media} /></td></tr>
        <tr><th>المطلوب</th><td>{pro.status === 'draft' ? 'حفظه كمسودة' : 'نشره'} (تختار أنت عند الموافقة)</td></tr>
      </tbody></table>
      <Preview html={String(pro.content || '')} />
    </>);
  }
  if (kind === 'post_update') {
    const keys = Object.keys(pro).filter((k) => k !== 'content');
    return (<>
      {!!keys.length && <table className="tbl"><tbody>{keys.map((k) => (
        <tr key={k}><th style={{ width: 140 }}>{FIELD[k] || k}</th>
          <td>{k === 'cover' ? <><div className="muted small">الآن:</div><CoverImg c={cur.coverMediaId ? { media: cur.coverMediaId as number } : null} media={media} /><div className="muted small">المقترح:</div><CoverImg c={pro.cover as Cover} media={media} /></>
            : k === 'status' ? <>{STATE[String(cur.status)]} ← <b>{STATE[String(pro.status)]}</b></>
            : <><div className="muted">{str(cur[k])}{len(cur[k])}</div><div><b>{str(pro[k])}</b>{len(pro[k])}</div></>}
            {k === 'slug' && <div className="muted small">سيُضاف تحويل 301 تلقائياً من الرابط القديم.</div>}</td></tr>))}
      </tbody></table>}
      {'content' in pro && live && <><TextDiff before={live.content} after={String(pro.content)} /><Preview html={String(pro.content)} /></>}
    </>);
  }
  const row = (label: string, now: unknown, next: unknown) => next !== undefined ? (
    <><tr><th style={{ width: 120 }}>{label} الآن</th><td>{str(now)}{len(now)}</td></tr>
      <tr><th>{label} المقترح</th><td><b>{str(next)}</b>{len(next)}</td></tr></>) : null;
  return <table className="tbl"><tbody>
    {row('العنوان', cur.shownTitle, pro.title)}{row('الوصف', cur.shownDescription, pro.description)}
    {row('عنوان المشاركة', cur.ogTitle, pro.ogTitle)}{row('وصف المشاركة', cur.ogDescription, pro.ogDescription)}
    {row('إخفاء من جوجل', cur.noindex, pro.noindex)}
  </tbody></table>;
}

export default async function Suggestions({ searchParams }: { searchParams: Promise<{ show?: string; done?: string; post?: string }> }) {
  await requireUser('editor');
  const sp = await searchParams;
  const history = sp.show === 'history';
  const rows = await db.select({ sg: s.seoSuggestions, key: s.mcpTokens.name, by: s.users.displayName }).from(s.seoSuggestions)
    .leftJoin(s.mcpTokens, eq(s.mcpTokens.id, s.seoSuggestions.tokenId)).leftJoin(s.users, eq(s.users.id, s.seoSuggestions.decidedBy))
    .where(history ? inArray(s.seoSuggestions.status, ['approved', 'rejected', 'outdated']) : eq(s.seoSuggestions.status, 'pending'))
    .orderBy(desc(s.seoSuggestions.createdAt)).limit(history ? 200 : 100);
  // live article bodies (for the text comparison) and library images (covers) the cards need
  const postIds = [...new Set(rows.filter((r) => r.sg.kind === 'post_update' && 'content' in (r.sg.proposed as V) && r.sg.postId).map((r) => r.sg.postId!))];
  const live = new Map((postIds.length ? await db.select({ id: s.posts.id, content: s.posts.content }).from(s.posts).where(inArray(s.posts.id, postIds)) : []).map((p) => [p.id, p]));
  const mediaIds = rows.flatMap(({ sg }) => { const p = sg.proposed as V, c = sg.current as V; return [(p.cover as { media?: number } | null)?.media, c.coverMediaId as number | undefined]; }).filter((x): x is number => !!x);
  const media = new Map((mediaIds.length ? await db.select({ id: s.media.id, path: s.media.path }).from(s.media).where(inArray(s.media.id, mediaIds)) : []).map((m) => [m.id, m.path]));
  // on the public site, not here: the dashboard's own host answers 404 to anything outside /admin
  const site = await publicOrigin();
  const link = (kind: Kind, target: string) => kind === 'term' ? null : publicUrl(site, kind === 'page_seo' || kind.startsWith('redirect') ? target : `/${target}/`);
  return (
    <>
      <div className="top"><h1>اقتراحات الذكاء الاصطناعي</h1>
        <a className="btn btn-s btn-sm" href={history ? '/admin/suggestions/' : '/admin/suggestions/?show=history'}>{history ? 'الاقتراحات المفتوحة' : 'السجل'}</a></div>
      <p className="muted small" style={{ marginBottom: 14 }}>
        تغييرات اقترحها مساعد ذكاء اصطناعي: سيو، مقالات جديدة، تعديل مقالات (النص والعنوان والرابط والوسوم والصورة والسيو والنشر)، حذف مقالات، وسوم وتصنيفات، تحويلات.
        لا يتغير شيء في الموقع حتى توافق. الموافقة تطبّق التغيير فوراً باسمك كما لو عدّلته بنفسك (مع نسخة في سجل التعديلات، وتحويل 301 تلقائي إذا تغيّر رابط مقال منشور).
        إذا عدّل أحدٌ الشيء نفسه بعد الاقتراح، يُعلَّم الاقتراح «قديماً» ولا يُطبَّق.
      </p>
      {sp.done === 'approved' && <div className="msg ok" role="status">تمت الموافقة وطُبّق التغيير على الموقع.{sp.post && <> <a href={`/admin/posts/${Number(sp.post)}/`}>فتح المقال في المحرر</a></>}</div>}
      {sp.done === 'rejected' && <div className="msg ok" role="status">تم رفض الاقتراح، ولم يتغير شيء في الموقع.</div>}
      {!rows.length && <div className="card muted">{history ? 'لا يوجد سجل بعد.' : 'لا توجد اقتراحات بانتظارك.'}</div>}
      {rows.map(({ sg, key, by }) => {
        const kind = sg.kind as Kind, href = link(kind, sg.target);
        return (
          <section className="card" key={sg.id} style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <div><b>{KIND[kind] || kind}</b>{href && kind !== 'post_create' ? <> · <a href={href} target="_blank" rel="noopener" className="t" dir="ltr">{decodeURIComponent(href.slice(site.length))}</a></> : kind === 'term' ? <> · {sg.target}</> : null}</div>
              <div className="muted small">{key || 'مفتاح محذوف'} · {sg.createdAt.toISOString().slice(0, 16).replace('T', ' ')}{history && <> · {STATUS[sg.status]}{by ? ` (${by})` : ''}</>}</div>
            </div>
            <Compare kind={kind} cur={sg.current as V} pro={sg.proposed as V} live={sg.postId ? live.get(sg.postId) : undefined} media={media} />
            {sg.reason && <p className="small" style={{ margin: '8px 0' }}><b>السبب:</b> {sg.reason}</p>}
            {!history && <Decide id={sg.id} create={kind === 'post_create'} />}
          </section>);
      })}
    </>
  );
}
