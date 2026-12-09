import { desc, eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { db, schema as s } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { KeyForm } from './KeyForm';
import { revokeKeyAction } from './actions';

export const metadata = { title: 'وكلاء الذكاء الاصطناعي' };
const SCOPE = { read: 'قراءة فقط', suggest: 'قراءة + اقتراح' } as const;
const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : '—');

export default async function AiKeys() {
  await requireUser('admin');
  const host = (await headers()).get('host') || '';
  const base = `${host.startsWith('localhost') || host.startsWith('admin.localhost') ? 'http' : 'https'}://${host}`;
  const rows = await db.select({ k: s.mcpTokens, by: s.users.displayName }).from(s.mcpTokens).leftJoin(s.users, eq(s.users.id, s.mcpTokens.userId)).orderBy(desc(s.mcpTokens.createdAt));
  const now = new Date();
  return (
    <>
      <div className="top"><h1>وكلاء الذكاء الاصطناعي (MCP)</h1></div>
      <p className="muted small" style={{ marginBottom: 14 }}>
        مفاتيح تسمح لمساعد ذكاء اصطناعي مثل Claude بقراءة سيو الموقع (المقالات، الصفحات، التحويلات، الروابط المكسورة، الزيارات) واقتراح تحسينات.
        لا يستطيع أي مفتاح نشر شيء أو تعديل نص مقال أو رابطه: كل اقتراح ينتظر موافقة محرر في صفحة «اقتراحات الذكاء الاصطناعي».
        أنشئ مفتاحاً لكل استخدام، وألغِه عند انتهاء الحاجة إليه.
      </p>
      <section className="card" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0 }}>الطريقة الأسهل: تسجيل الدخول</h2>
        <p className="small">في claude.ai (أو تطبيق Claude): الإعدادات ← الموصلات ← إضافة موصل مخصص، والصق هذا الرابط بدون أي مفتاح، ثم اضغط «اتصال».
          ستفتح هذه اللوحة: سجّل الدخول ووافق واختر الصلاحية. يظهر الربط في القائمة أدناه ويمكن إلغاؤه في أي وقت.</p>
        <input className="in num" readOnly value={`${base}/api/mcp/`} dir="ltr" />
        <p className="muted small" style={{ marginBottom: 0 }}>Claude Code: <span dir="ltr" className="num">claude mcp add --transport http bynh-seo {base}/api/mcp/</span> ثم <span dir="ltr">/mcp</span> لتسجيل الدخول.</p>
      </section>
      <section className="card" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0 }}>أو: مفتاح يدوي</h2>
        <p className="muted small">للبرامج التي لا تدعم تسجيل الدخول (مثل Claude API أو سكربتات).</p>
        <KeyForm base={base} />
      </section>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>الاسم</th><th>الصلاحية</th><th>ينتهي بـ</th><th>أنشأه</th><th>أُنشئ</th><th>آخر استخدام</th><th>ينتهي</th><th></th></tr></thead>
        <tbody>{rows.map(({ k, by }) => {
          // a "sign in" connection renews its one-hour key with its refresh token: it lives as long as that does
          const until = k.clientId ? k.refreshExpiresAt : k.expiresAt;
          const dead = !!k.revokedAt || (!!until && until < now);
          return (
            <tr key={k.id} style={dead ? { opacity: 0.5 } : undefined}>
              <td className="t">{k.name}</td><td>{SCOPE[k.scope]}</td><td className="num" dir="ltr">{k.clientId ? 'تسجيل دخول' : `…${k.hint}`}</td><td>{by || '—'}</td>
              <td className="num">{d(k.createdAt)}</td><td className="num">{d(k.lastUsedAt)}</td>
              <td className="num">{k.revokedAt ? 'أُلغي' : until && until < now ? 'منتهٍ' : k.clientId ? `${d(until)} (يتجدد)` : d(until)}</td>
              <td>{!dead && <form action={revokeKeyAction}><input type="hidden" name="id" value={k.id} /><button className="btn btn-d btn-sm">إلغاء</button></form>}</td>
            </tr>);
        })}
        {!rows.length && <tr><td colSpan={8} className="muted">لا توجد مفاتيح بعد.</td></tr>}
        </tbody></table></div>
    </>
  );
}
