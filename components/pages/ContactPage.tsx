// /contact-us/ in the new design. Copy is verbatim from bynh.sa.
import { PageHero, Dm, Ico, APP } from '@/components/inner/ui';

export default function ContactPage() {
  return (
    <>
      <PageHero crumbs={['تواصل معنا']} kicker="تواصل" title={<>تواصـــل <span>معنا</span></>}>
        <p>نُقدّر اهتمامكم وثقتكم في خدماتنا القانونية.</p>
        <p>إذا كانت لديكم أي استفسارات، مقترحات، أو طلب مساعدة، فإن فريق “بينه” مستعد لخدمتكم بكل احترافية واحترام.</p>
        <p>يضم تطبيق بينه القانوني نخبة من المحامين والمحاميات المرخّصين من وزارة العدل في المملكة العربية السعودية، كما يقدّم خدمات واستشارات قانونية متخصصة تغطي مختلف المجالات، بطريقة مرنة وآمنة تتناسب مع احتياج كل عميل.</p>
        <p>يمكنكم <a className="ulink" href={APP}>تحميل تطبيق “بينه للاستشارات القانونية</a>” لبدء تجربة قانونية سهلة، موثوقة، وسرّية.</p>
      </PageHero>

      <section className="cx2">
        <div className="wrap">
          <div className="cx2__grid">
            <div className="ic ic--ink cx2__main">
              <div className="ic__top"><span className="ic__i"><Ico id="chat" /></span></div>
              <h3>معلومات التواصل</h3>
              <div className="mailrow"><span>الدعم الفني</span><b dir="ltr">support@bynh.sa</b><button type="button" className="copy-btn" data-copy="support@bynh.sa">نسخ</button></div>
              <div className="mailrow"><span>علاقات المحامين</span><b dir="ltr">lawyers@bynh.sa</b><button type="button" className="copy-btn" data-copy="lawyers@bynh.sa">نسخ</button></div>
              <div className="mailrow"><span>واتساب</span><b dir="ltr">+966 920033469</b><a className="copy-btn" href="https://wa.me/966920033469" rel="noopener">فتح</a></div>
            </div>
            <div className="ic">
              <div className="ic__top"><span className="ic__i"><Ico id="calendar" /></span></div>
              <h3>ساعات العمل</h3>
              <p>نستقبل استفساراتكم خلال الأوقات التالية:</p>
              <ul className="hours"><li><span>من السبت إلى الخميس</span><b>من الساعة 9:00 صباحًا إلى 12:00 منتصف الليل</b></li><li><span>يوم الجمعة</span><b>من الساعة 9:00 صباحًا إلى 6:00 مساءً</b></li></ul>
              <p className="note-ok"><Ico id="check" />نلتزم بالرد على جميع الرسائل خلال مدة لا تتجاوز 24 ساعة.</p>
            </div>
            <a className="ic ic--flat cx2__faq" href="/الأسئلة-الشائعة/">
              <div className="ic__top"><span className="ic__i"><Ico id="doc" /></span></div>
              <h3>ربما تجد إجابتك هنا</h3>
              <p>قبل التواصل معنا، يمكنك زيارة صفحة الأسئلة الشائعة، حيث جمّعنا إجابات واضحة لأكثر الاستفسارات القانونية التي تردنا بشكل متكرر.</p>
              <p>قد تجد الإجابة التي تبحث عنها دون الحاجة إلى الانتظار.</p>
              <span className="textlink"><span>الأسئلة الشائعة</span><Ico id="arrow" /></span>
            </a>
          </div>
        </div>
      </section>

      <section className="dark say">
        <div className="wrap">
          <p className="kicker"><Dm />بينه</p>
          <p className="lede" style={{ marginInline: 'auto', textAlign: 'center', maxWidth: '60ch' }}>ندرك أن التعامل مع الأمور القانونية قد يكون حساسًا ومربكًا أحيانًا، ويحتاج إلى وضوح وثقة.</p>
          <p className="lede" style={{ marginInline: 'auto', textAlign: 'center', maxWidth: '60ch' }}>ولهذا نحن في بينه نوفّر الدعم القانوني الذي تحتاجونه في كل خطوة، بأسلوب مهني، آمن، وسهل الوصول.</p>
          <h2 className="say2">لأن الوصول إلى العدالة يبدأ بخطوة واعية، وتواصلكم معنا هو أولها.</h2>
        </div>
      </section>
    </>
  );
}
