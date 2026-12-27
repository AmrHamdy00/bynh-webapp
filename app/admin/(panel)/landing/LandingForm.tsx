'use client';
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import type { Tracking } from '@/lib/db/schema';
import { TOOLS } from '@/lib/landing-tools';
import { Msg } from '../../ui';
import { MediaPicker } from '../posts/MediaPicker';
import { saveLandingAction } from './actions';

export type LandingInput = { id: number | null; slug: string; title: string; status: 'draft' | 'published'; html: string; headCode: string; bodyCode: string;
  tracking: Tracking; description: string; ogImage: string; indexable: boolean };

const attr = (x: string) => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export default function LandingForm({ page, site, previewUrl, liveUrl }: { page: LandingInput; site: string; previewUrl: string | null; liveUrl: string | null }) {
  const [state, action, pending] = useActionState(saveLandingAction, undefined);
  useEffect(() => { if (state?.go) window.location.assign(state.go); }, [state]);
  const [picker, setPicker] = useState<'html' | 'og' | null>(null);
  const [ogImage, setOgImage] = useState(page.ogImage);
  const html = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const loadFile = async (f: File) => {
    if (html.current!.value.trim() && !confirm('سيُستبدل كود الصفحة الحالي بمحتوى الملف. متابعة؟')) return;
    html.current!.value = await f.text();
  };

  return (
    // submitted by hand: React would otherwise reset the fields after each save, losing the code when there is an error
    <form className="pform" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }}>
      <input type="hidden" name="id" value={page.id ?? ''} />
      <div className="pmain">
        <Msg state={state} />
        <div className="field"><label htmlFor="t">عنوان الصفحة</label><input className="in big" id="t" name="title" defaultValue={page.title} required maxLength={200} /></div>
        <div className="field"><label htmlFor="sl">الرابط</label>
          <div className="slug"><span className="ltr muted">{site}/</span><input className="in" id="sl" name="slug" defaultValue={page.slug} placeholder="summer-offer" required maxLength={90} /><span className="muted">/</span></div>
          {liveUrl && <span className="hint">إذا غيّرت الرابط يُحوَّل الرابط القديم تلقائياً (301)، فلا تتعطل الإعلانات.</span>}</div>

        <div className="field"><label htmlFor="h">كود الصفحة (HTML)</label>
          <div className="toolbar" style={{ marginBottom: 6 }}>
            <button type="button" className="btn btn-s btn-sm" onClick={() => file.current?.click()}>تحميل ملف HTML</button>
            <button type="button" className="btn btn-s btn-sm" onClick={() => setPicker('html')}>إدراج صورة</button>
            <input ref={file} type="file" accept=".html,.htm,text/html" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadFile(f); }} />
          </div>
          <textarea className="ta code" id="h" name="html" ref={html} defaultValue={page.html} spellCheck={false} style={{ minHeight: 460 }} />
          <span className="hint">صفحة كاملة (تبدأ بـ ‎&lt;html&gt;‎) أو محتوى الصفحة فقط. يمكن أن يحتوي على CSS وJavaScript.</span></div>

        <section className="card">
          <h2>أدوات التتبع</h2>
          <p className="small muted" style={{ marginBottom: 10 }}>اكتب المعرّف فقط، ويُضاف كود الأداة تلقائياً. إذا كانت الأداة مضافة داخل Google Tag Manager فلا تكررها هنا حتى لا تُحسب الزيارة مرتين.</p>
          <div className="grid g2">{TOOLS.map((t) => (
            <div className="field" key={t.key}><label htmlFor={`t_${t.key}`}>{t.label}</label><input className="in ltr" id={`t_${t.key}`} name={`t_${t.key}`} defaultValue={page.tracking[t.key] || ''} placeholder={t.hint} maxLength={60} /></div>))}</div>
          <div className="field"><label htmlFor="hc">كود إضافي داخل ‎&lt;head&gt;‎</label><textarea className="ta code" id="hc" name="headCode" defaultValue={page.headCode} spellCheck={false} /></div>
          <div className="field"><label htmlFor="bc">كود إضافي في نهاية ‎&lt;body&gt;‎</label><textarea className="ta code" id="bc" name="bodyCode" defaultValue={page.bodyCode} spellCheck={false} /></div>
        </section>
      </div>

      <aside className="pside">
        <section className="card">
          <h2>النشر</h2>
          <div className="field"><label htmlFor="ps">الحالة</label><select className="sel" id="ps" name="status" defaultValue={page.status}><option value="draft">مسودة</option><option value="published">منشورة</option></select></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-p" type="submit" disabled={pending}>{pending ? 'جارٍ…' : 'حفظ'}</button>
            {previewUrl && <a className="btn btn-s" href={previewUrl} target="_blank" rel="noopener">معاينة</a>}
            {liveUrl && <a className="btn btn-s" href={liveUrl} target="_blank" rel="noopener">عرض</a>}
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>المعاينة تعرض آخر نسخة محفوظة، وتعمل فيها أدوات التتبع.</p>
        </section>
        <section className="card">
          <h2>المشاركة والسيو</h2>
          <div className="field"><label htmlFor="de">الوصف</label><textarea className="ta" id="de" name="description" defaultValue={page.description} maxLength={400} /></div>
          <div className="field"><label htmlFor="og">صورة المشاركة</label><input className="in ltr" id="og" name="ogImage" value={ogImage} onChange={(e) => setOgImage(e.target.value)} maxLength={500} />
            <button type="button" className="btn btn-s btn-sm" onClick={() => setPicker('og')}>اختيار من الوسائط</button></div>
          <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" name="indexable" defaultChecked={page.indexable} /> إظهار الصفحة في محركات البحث</label>
        </section>
      </aside>
      {picker && <MediaPicker onClose={() => setPicker(null)} onPick={(m) => {
        if (picker === 'og') setOgImage(m.sizes?.large?.path || m.path);
        else { const el = html.current!; el.setRangeText(`<img src="${attr(m.path)}" alt="${attr(m.alt)}"${m.width ? ` width="${m.width}" height="${m.height}"` : ''}>`, el.selectionStart, el.selectionEnd, 'end'); }
        setPicker(null);
      }} />}
    </form>
  );
}
