// /التسجيل/ in the new design. Copy is verbatim from bynh.sa. The form is wired in components/Behaviors.tsx.
import { PageHero, Ico } from '@/components/inner/ui';

export default function RegisterPage() {
  return (
    <>
      <PageHero small crumbs={['التسجيل']} kicker="التسجيل" title={<>سجــل طــلبك <span>الآن</span></>} />
      <section className="reg">
        <div className="wrap">
          <form className="rform" id="regForm" noValidate>
            <label className="field"><span>الاسم *</span><input id="f-name" name="name" type="text" autoComplete="name" placeholder="الاسم*" required /></label>
            <label className="field"><span>البريد الاكتروني *</span><input id="f-email" name="email" type="email" autoComplete="email" dir="ltr" placeholder="البريد الاكتروني*" required /></label>
            <label className="field"><span>رقم الهاتف *</span><input id="f-phone" name="phone" type="tel" autoComplete="tel" dir="ltr" placeholder="رقم الهاتف*" required /></label>
            <label className="field"><span>الباقه *</span><select id="f-pkg" name="package" required><option value="">الباقه*</option><option>تأسيس الشركة (1350 ريال)</option><option>تأسيس وهيكلة الشركة (2650 ريال)</option></select></label>
            <label className="field full"><span>ملاحظات</span><textarea id="f-notes" name="notes" rows={5} placeholder="ملاحظات"></textarea></label>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden', clipPath: 'inset(50%)', pointerEvents: 'none' }} />
            <p className="ferr full" id="fErr" hidden role="alert">يرجى تعبئة الحقول المطلوبة (*) بشكل صحيح.</p>
            <div className="full"><button className="btn btn--lg" type="submit"><span>تسجيــل الطلب</span></button></div>
          </form>
          <div className="rdone" id="regDone" hidden role="status"><span className="rdone__i"><Ico id="check" /></span><h2>تم استلام طلبك</h2><button type="button" className="btn btn--ghost" id="regAgain"><span>طلب جديد</span></button></div>
        </div>
      </section>
    </>
  );
}
