import { requireUser } from '@/lib/auth/session';
import { getClient, readPending } from '@/lib/mcp/oauth';
import { ActionForm, Submit } from '../ui';
import { decideConnectAction } from './actions';

export const metadata = { title: 'ربط تطبيق ذكاء اصطناعي' };

/** Approval page for "sign in with your dashboard account" (OAuth) from claude.ai / Claude Code. See lib/mcp/oauth.ts. */
export default async function Connect() {
  const me = await requireUser('admin');
  const p = await readPending();
  const client = p ? await getClient(p.clientId) : null;
  const back = p ? new URL(p.redirectUri).host : '';
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-brand"><img src="/img/mark.png" alt="" />بيّنــه — لوحة التحكم</div>
        <h1>ربط تطبيق ذكاء اصطناعي</h1>
        {!p || !client ? (
          <>
            <p className="lead">لا يوجد طلب ربط بانتظار موافقتك، أو انتهت مهلته (15 دقيقة). ارجع إلى التطبيق واضغط «اتصال» مرة أخرى.</p>
            <a className="btn btn-s btn-block" href="/admin/">لوحة التحكم</a>
          </>
        ) : (
          <>
            <p className="lead">
              يطلب <b>{client.name}</b> الوصول إلى سيو الموقع والمدونة باسمك ({me.displayName}). سيعود المتصفح بعد ذلك إلى <b dir="ltr">{back}</b>.
            </p>
            <ActionForm action={decideConnectAction}>
              <fieldset className="field" style={{ border: 0, padding: 0 }}>
                <legend style={{ marginBottom: 6 }}>الصلاحية</legend>
                <label style={{ display: 'block', marginBottom: 6 }}><input type="radio" name="scope" value="read" defaultChecked={p.scope === 'read'} /> قراءة فقط (المقالات، الصفحات، التحويلات، الزيارات)</label>
                <label style={{ display: 'block' }}><input type="radio" name="scope" value="suggest" defaultChecked={p.scope === 'suggest'} /> قراءة + اقتراح تعديلات (كل اقتراح ينتظر موافقة محرر)</label>
              </fieldset>
              <p className="muted small">لا يرى التطبيق المستخدمين أو كلمات المرور أو الطلبات أو سجل النشاط، ولا ينشر شيئاً بنفسه. يظهر الربط في «وكلاء الذكاء الاصطناعي» ويمكن إلغاؤه في أي وقت.</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <Submit className="btn btn-p">السماح</Submit>
                <button className="btn btn-s" type="submit" name="decision" value="deny">رفض</button>
              </div>
            </ActionForm>
          </>
        )}
      </div>
    </main>
  );
}
