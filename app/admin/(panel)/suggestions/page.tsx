import { desc, eq, inArray } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { Decide } from './Decide';

export const metadata = { title: 'اقتراحات الذكاء الاصطناعي' };
const KIND = { post_seo: 'سيو مقال', page_seo: 'سيو صفحة', redirect: 'تحويل' } as const;
const STATUS = { pending: 'بانتظار المراجعة', approved: 'طُبّق', rejected: 'رُفض', outdated: 'قديم (تغيّر الأصل)' } as const;
type V = Record<string, unknown>;
const str = (v: unknown) => (v == null || v === '' ? '—' : String(v));
const len = (v: unknown) => (typeof v === 'string' ? <span className="muted small num"> ({v.length} حرفاً)</span> : null);

function Compare({ kind, cur, pro }: { kind: keyof typeof KIND; cur: V; pro: V }) {
  if (kind === 'redirect') return (
    <table className="tbl"><tbody>
      <tr><th style={{ width: 120 }}>الآن</th><td className="t">{cur.to ? `يحوّل إلى ${cur.to}` : 'لا يوجد تحويل (صفحة غير موجودة 404)'}</td></tr>
      <tr><th>المقترح</th><td className="t"><b>301 ← {str(pro.to)}</b></td></tr>
    </tbody></table>);
  const row = (label: string, now: unknown, next: unknown) => next ? (
    <><tr><th style={{ width: 120 }}>{label} الآن</th><td>{str(now)}{len(now)}</td></tr>
      <tr><th>{label} المقترح</th><td><b>{str(next)}</b>{len(next)}</td></tr></>) : null;
  return <table className="tbl"><tbody>{row('العنوان', cur.shownTitle, pro.title)}{row('الوصف', cur.shownDescription, pro.description)}</tbody></table>;
}

export default async function Suggestions({ searchParams }: { searchParams: Promise<{ show?: string; done?: string }> }) {
  await requireUser('editor');
  const sp = await searchParams;
  const history = sp.show === 'history';
  const rows = await db.select({ sg: s.seoSuggestions, key: s.mcpTokens.name, by: s.users.displayName }).from(s.seoSuggestions)
    .leftJoin(s.mcpTokens, eq(s.mcpTokens.id, s.seoSuggestions.tokenId)).leftJoin(s.users, eq(s.users.id, s.seoSuggestions.decidedBy))
    .where(history ? inArray(s.seoSuggestions.status, ['approved', 'rejected', 'outdated']) : eq(s.seoSuggestions.status, 'pending'))
    .orderBy(desc(s.seoSuggestions.createdAt)).limit(200);
  return (
    <>
      <div className="top"><h1>اقتراحات الذكاء الاصطناعي</h1>
        <a className="btn btn-s btn-sm" href={history ? '/admin/suggestions/' : '/admin/suggestions/?show=history'}>{history ? 'الاقتراحات المفتوحة' : 'السجل'}</a></div>
      <p className="muted small" style={{ marginBottom: 14 }}>
        تغييرات اقترحها مساعد ذكاء اصطناعي. لا يتغير شيء في الموقع حتى توافق. الموافقة تطبّق التغيير فوراً كما لو عدّلته بنفسك (مع نسخة في سجل التعديلات).
        إذا عدّل أحدٌ الشيء نفسه بعد الاقتراح، يُعلَّم الاقتراح «قديماً» ولا يُطبَّق.
      </p>
      {sp.done === 'approved' && <div className="msg ok" role="status">تمت الموافقة وطُبّق التغيير على الموقع.</div>}
      {sp.done === 'rejected' && <div className="msg ok" role="status">تم رفض الاقتراح، ولم يتغير شيء في الموقع.</div>}
      {!rows.length && <div className="card muted">{history ? 'لا يوجد سجل بعد.' : 'لا توجد اقتراحات بانتظارك.'}</div>}
      {rows.map(({ sg, key, by }) => {
        const href = sg.kind === 'post_seo' ? `/${sg.target}/` : sg.target;
        return (
          <section className="card" key={sg.id} style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <div><b>{KIND[sg.kind]}</b> · <a href={href} target="_blank" rel="noopener" className="t">{href}</a></div>
              <div className="muted small">{key || 'مفتاح محذوف'} · {sg.createdAt.toISOString().slice(0, 16).replace('T', ' ')}{history && <> · {STATUS[sg.status]}{by ? ` (${by})` : ''}</>}</div>
            </div>
            <Compare kind={sg.kind} cur={sg.current as V} pro={sg.proposed as V} />
            {sg.reason && <p className="small" style={{ margin: '8px 0' }}><b>السبب:</b> {sg.reason}</p>}
            {!history && <Decide id={sg.id} />}
          </section>);
      })}
    </>
  );
}
