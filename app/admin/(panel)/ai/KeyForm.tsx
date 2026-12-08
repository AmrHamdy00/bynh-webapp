'use client';
import { useActionState, useState } from 'react';
import { Submit } from '../../ui';
import { createKeyAction, type KeyState } from './actions';

/** Creates a key and shows it once, with ready-to-paste connection settings. */
export function KeyForm({ base }: { base: string }) {
  const [state, action] = useActionState<KeyState, FormData>(createKeyAction, undefined);
  const [copied, setCopied] = useState('');
  const copy = (k: string, v: string) => { navigator.clipboard.writeText(v); setCopied(k); setTimeout(() => setCopied(''), 1500); };
  if (state?.key) {
    const url = `${base}/api/mcp/`, keyUrl = `${base}/api/mcp/${state.key}/`;
    const code = `claude mcp add --transport http bynh-seo ${url} --header "Authorization: Bearer ${state.key}"`;
    return (
      <div>
        <div className="msg warn">انسخ المفتاح الآن واحفظه في مكان آمن: لن يظهر مرة أخرى. من يملكه يستطيع قراءة سيو الموقع (وتقديم اقتراحات إن كانت صلاحيته "اقتراح"). إن فقدته أو تسرّب، ألغِه من القائمة وأنشئ غيره.</div>
        <div className="field"><label>المفتاح «{state.name}»</label>
          <div style={{ display: 'flex', gap: 8 }}><input className="in num" readOnly value={state.key} dir="ltr" /><button className="btn btn-s" type="button" onClick={() => copy('k', state.key!)}>{copied === 'k' ? 'نُسخ ✓' : 'نسخ'}</button></div></div>
        <div className="field"><label>Claude Code (الطرفية)</label>
          <div style={{ display: 'flex', gap: 8 }}><input className="in num" readOnly value={code} dir="ltr" /><button className="btn btn-s" type="button" onClick={() => copy('c', code)}>{copied === 'c' ? 'نُسخ ✓' : 'نسخ'}</button></div></div>
        <div className="field"><label>claude.ai ← الإعدادات ← الموصلات ← إضافة موصل مخصص (رابط يحتوي المفتاح، لا تشاركه)</label>
          <div style={{ display: 'flex', gap: 8 }}><input className="in num" readOnly value={keyUrl} dir="ltr" /><button className="btn btn-s" type="button" onClick={() => copy('u', keyUrl)}>{copied === 'u' ? 'نُسخ ✓' : 'نسخ'}</button></div></div>
        <p className="muted small">الشرح الكامل خطوة بخطوة في docs/MCP.md.</p>
        <button className="btn btn-p" type="button" onClick={() => window.location.reload()}>تم، حفظت المفتاح</button>
      </div>
    );
  }
  return (
    <form action={action} className="grid g4">
      {state?.error && <div className="msg err" role="alert" style={{ gridColumn: '1 / -1' }}>{state.error}</div>}
      <div className="field"><label htmlFor="kn">الاسم</label><input className="in" id="kn" name="name" placeholder="Claude — مراجعة السيو" maxLength={80} required /></div>
      <div className="field"><label htmlFor="ks">الصلاحية</label><select className="sel" id="ks" name="scope" defaultValue="read">
        <option value="read">قراءة فقط</option><option value="suggest">قراءة + اقتراح تعديلات (تحتاج موافقة)</option></select></div>
      <div className="field"><label htmlFor="kd">ينتهي بعد</label><select className="sel" id="kd" name="days" defaultValue="90">
        <option value="30">30 يوماً</option><option value="90">90 يوماً</option><option value="365">سنة</option><option value="0">لا ينتهي</option></select></div>
      <div className="field"><label>&nbsp;</label><Submit className="btn btn-p">إنشاء مفتاح</Submit></div>
    </form>
  );
}
