/**
 * Site chrome from the new design (public/assets/css/main.css): icon sprite, floating nav, mobile menu,
 * footer and the phone download dock. On the homepage the section links are in-page anchors; elsewhere
 * they point back to the homepage sections.
 */
import { SPRITE } from './home/markup';

const APP = 'https://bynh.go.link/1mPkZ';
const LOGIN = 'https://client.bynh.app/';
const SECTIONS: [string, string][] = [
  ['consult', 'الاستشارات'], ['how', 'كيف يعمل'], ['finder', 'وش تحتاج؟'],
  ['services', 'الخدمات'], ['lawyers', 'المحامون'], ['faq', 'الأسئلة الشائعة'],
];

/* symbols the inner pages use that the new set doesn't draw (same stroke style) */
const EXTRA = `
<symbol id="i-doc" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4M9 12.5h6M9 16h4"/></symbol>
<symbol id="i-docok" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4"/><path d="m9.5 14 1.8 1.8 3.4-3.6"/></symbol>
<symbol id="i-docup" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4M12 17v-6M9.5 13.5 12 11l2.5 2.5"/></symbol>
<symbol id="i-docpen" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4M9 16l4.5-4.5 1.5 1.5L10.5 17.5H9z"/></symbol>
<symbol id="i-docfwd" viewBox="0 0 24 24"><path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z"/><path d="M14 3v4h4M15 14H9M11.5 11.5 9 14l2.5 2.5"/></symbol>
<symbol id="i-cal" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></symbol>
<symbol id="i-user" viewBox="0 0 24 24"><path d="M12 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z"/><path d="M5 20a7 7 0 0 1 14 0"/></symbol>
<symbol id="i-img" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="m3 16 5-5 4 4 3-3 6 6"/></symbol>
<symbol id="i-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>
<symbol id="i-dl" viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4 17v1.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V17"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><path d="M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3 3 0 0 1 0 6M18 14.5a5.5 5.5 0 0 1 3.5 5.5"/></symbol>`;

export function Sprite() {
  return <svg className="sprite" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPRITE + EXTRA }} />;
}

export function Nav({ home = false }: { home?: boolean }) {
  const at = (id: string) => (home ? `#${id}` : `/#${id}`);
  return (
    <>
      <a className="skip" href="#main">انتقل إلى المحتوى</a>
      <header className="nav" data-nav>
        <div className="nav__bar">
          <a className="logo" href={home ? '#top' : '/'} aria-label="بينه، الصفحة الرئيسية"><i></i></a>
          <nav className="nav__links" aria-label="التنقل الرئيسي">
            {SECTIONS.map(([id, t]) => <a key={id} href={at(id)}>{t}</a>)}
          </nav>
          <div className="nav__end">
            <a className="nav__login" href={LOGIN}>تسجيل الدخول</a>
            <a className="btn btn--sm" href={APP}><span>تحميل التطبيق</span></a>
            <button className="burger" type="button" aria-expanded="false" aria-controls="menu" aria-label="فتح القائمة"><i></i><i></i></button>
          </div>
        </div>
      </header>
      <div className="menu onink" id="menu" hidden>
        <nav aria-label="قائمة الجوال">
          {SECTIONS.map(([id, t]) => <a key={id} href={at(id)}>{t}</a>)}
          <a href="/المدونة/">المدونة</a>
          <a href={LOGIN}>تسجيل الدخول</a>
        </nav>
        <a className="btn btn--lg" href={APP}><span>تحميل التطبيق</span><i className="dm" aria-hidden="true"></i></a>
      </div>
    </>
  );
}

export function Footer() {
  return (
    <>
      <footer className="foot deep">
        <div className="wrap">
          <div className="foot__grid">
            <div className="foot__about">
              <span className="logo logo--lg" aria-hidden="true"><i></i></span>
              <h2>عن بينـــه</h2>
              <p>منصة قانونية رقمية تقدم كافة الخدمات والاستشارات القانونية التي تسهل وصول العملاء إلى نخبة من المحامين المرخصين من وزارة العدل</p>
            </div>
            <nav aria-labelledby="f1">
              <h2 id="f1">روابط هامة</h2>
              <a href="/contact-us/">تواصل معنا</a>
              <a href="/الأسئلة-الشائعة/">الأسئلة الشائعة</a>
              <a href="/المدونة/">المدونة</a>
            </nav>
            <nav aria-labelledby="f2">
              <h2 id="f2">انضم لمجتمعنا</h2>
              <a href="/about-us/">من نحن</a>
              <a href="/طلب-تسجيل-محامي/">انضم كمحامي</a>
              <a href={LOGIN}>تسجيل الدخول</a>
            </nav>
            <nav aria-labelledby="f3">
              <h2 id="f3">خدمات بينه</h2>
              <a href="/استشارات-قانونية/">الاستشارات القانونية</a>
              <a href="/خدمات-قانونية/">الخدمات القانونية</a>
              <a href={APP}>تحميل التطبيق</a>
            </nav>
          </div>
          <ul className="foot__social" aria-label="حسابات بينه">
            <li><a href="https://wa.me/966920033469">واتساب</a></li>
            <li><a href="https://www.instagram.com/bynh_sa">إنستغرام</a></li>
            <li><a href="https://www.linkedin.com/company/bynh/">لينكدإن</a></li>
            <li><a href="https://x.com/bynh_sa">إكس</a></li>
            <li><a href="https://www.facebook.com/bynh.sa">فيسبوك</a></li>
            <li><a href="https://www.tiktok.com/@bynh_sa">تيك توك</a></li>
          </ul>
          <div className="foot__base">
            <p>جميع الحقوق محفوظة © شركة بينه للاتصالات وتقنية المعلومات</p>
            <p>
              <a href="/privacy-policy/">سياسة الخصوصية</a><span aria-hidden="true"> · </span>
              <a href="/terms-and-conditions/">الشروط والأحكام</a><span aria-hidden="true"> · </span>
              <a href="/service-provider-agreement/">اتفاقية الاستخدام (مزود الخدمة)</a>
            </p>
          </div>
        </div>
      </footer>
      <div className="dock" data-dock aria-hidden="true">
        <img src="/assets/img/favicon-180.png" width={44} height={44} alt="" />
        <p><b>تطبيق بينه</b><span>استشارات وخدمات قانونية</span></p>
        <a className="btn btn--sm" href={APP} tabIndex={-1}><span>تحميل</span></a>
      </div>
    </>
  );
}
