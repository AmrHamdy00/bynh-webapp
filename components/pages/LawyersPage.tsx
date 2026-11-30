// /طلب-تسجيل-محامي/ in the new design. Copy is verbatim from bynh.sa.
import { PageHero, Head, Card, Duo, Stage, Dev, Dm, Ico } from '@/components/inner/ui';

const JOIN = 'https://lawyers.bynh.app/register/step-one';
const SERVICES = [
  'تقديم الاستشارات القانونية المكتوبة أو الصوتية أو المرئية',
  'صياغة العقود والاتفاقيات بأنواعها',
  'حضور الجلسات والنيابة عن الموكلين',
  'مراجعة ودراسة القضايا وتقديم الرأي القانوني فيها',
  'المرافعة أمام الجهات القضائية وغيرها من الخدمات القانونية حسب تخصصك',
];

export default function LawyersPage() {
  return (
    <>
      <PageHero
        crumbs={['انضم كمحامي']}
        kicker="للمحامين"
        title={<>طــلب تسجيــل <span>محــامي</span></>}
        actions={<a className="btn btn--lg" href={JOIN}><span>ابـــــدأ الآن</span><Dm /></a>}
        visual={<Stage tall><Dev src="/assets/img/lawyer-screen.jpg?v=1" alt="لوحة المحامي في تطبيق بينه" /></Stage>}
      >
        <p>إنضمامك الى بينه سيتيح لك فرصة تنظيم الطلبات من استشارات قانونية ودراسة القضايا الواردة من العملاء حسب ماتقوم بتقديره مقابل اتعاب كل خدمة، مع امكانية انشاء ملف تعريفي خاص بك لعرض خبراتك وتخصصاتك وغيرها.</p>
      </PageHero>

      <section>
        <div className="wrap">
          <Duo kicker="من خلال بينه" title="يمكنك استقبال طلبات من عملاء يبحثون عن محامٍ مرخّص لتقديم خدمات مثل:"
            visual={<div className="shot"><img src="/img/law-board.webp" width={1400} height={835} alt="لوحة تحكم المحامي في بينه على الحاسب" loading="lazy" decoding="async" /></div>}>
            <ul className="ticks2">{SERVICES.map((t) => <li key={t}><i><Ico id="check" /></i><span>{t}</span></li>)}</ul>
            <p>تستطيع تحديد أتعابك لكل خدمة، وإنشاء ملف تعريفي يعكس خبراتك وتخصصاتك، مع دعم تقني متواصل وتنظيم مواعيد مرن يتيح لك التركيز على عملك دون انشغال بالجوانب الإدارية.</p>
            <p>كما تتيح المنصة نظام تقييم شفاف من العملاء، يعزّز من حضورك المهني ويُبرز تميّزك في السوق.</p>
          </Duo>
        </div>
      </section>

      <section className="dark say">
        <div className="wrap">
          <p className="kicker"><Dm />الثقة</p>
          <h2 className="say2">جميع المحامين المنضمين إلى بينه حاصلون على ترخيص من وزارة العدل في المملكة العربية السعودية،</h2>
          <p className="lede" style={{ marginInline: 'auto', textAlign: 'center' }}>مما يضمن جودة الخدمة ويمنح العملاء الثقة، ويمنحك أنت فرصة التوسع والاستقرار المهني.</p>
          <ul className="stats stats--3">
            <li><p className="stats__n" dir="ltr"><sup>+</sup>10,000</p><p className="stats__l">متوسط عدد العملاء شهرياً</p></li>
            <li><p className="stats__n" dir="ltr"><sup>+</sup>234,000</p><p className="stats__l">متوسط الزيارات الشهرية</p></li>
            <li><p className="stats__n" dir="ltr"><sup>+</sup>1,500</p><p className="stats__l">محامي مسجل</p></li>
          </ul>
        </div>
      </section>

      <section>
        <div className="wrap">
          <Head kicker="انضم كمحامي" title="لماذا تختار بينـــه كشريك؟" lede={<>
            <p>في بيئة مهنية تتغير باستمرار وتزداد فيها التحديات، يحتاج المحامي إلى أدوات ذكية، وشراكة تواكب طموحه وتدعمه في كل مرحلة.</p>
            <p>من هنا، جاءت بينه لتكون أكثر من مجرد منصة قانونية، بل مساحة مهنية موثوقة تمنحك ما تحتاجه لتوسيع أعمالك والتركيز على ما تجيده.</p>
          </>} />
          <div className="icards icards--3">
            <Card icon="users" n="01" title="زيادة قاعدة العملاء"><p>في بينه، نتيح لك فرصة الظهور أمام عدد أكبر من العملاء الباحثين عن محامٍ موثوق.</p><p>من خلال تواجدك على المنصة، تتوسّع قاعدة عملائك وتزداد احتمالية حصولك على قضايا جديدة بشكل مستمر.</p></Card>
            <Card icon="badge" n="02" tone="flat" title="تعزيز حضورك المهني"><p>مجرد انضمامك إلى منصة مرخّصة وموثوقة مثل بينه يضعك أمام العملاء كمحامٍ معتمد واحترافي.</p><p>نحرص على تقديمك بصورة مهنية تعكس خبرتك، وتبني الثقة بينك وبين عملائك.</p></Card>
            <Card icon="calendar" n="03" tone="ink" title="إدارة مرنة لوقتك"><p>نوفّر لك تقنيات متقدمة تساعدك على تنظيم مواعيدك، جدولة الجلسات، والتواصل مع عملائك بكل سهولة.</p><p>المنصة تدعم التواصل المكتوب، المرئي، أو الصوتي، لتناسب رغبة العميل وطبيعة كل حالة قانونية وتوفّر عليك الجهد والوقت.</p></Card>
          </div>
        </div>
      </section>

      <section className="end deep cc">
        <div className="wrap">
          <p className="kicker"><Dm />سجـــل الآن</p>
          <h2 className="cc__h">وش تنتظــــر؟</h2>
          <a className="btn btn--xl" href={JOIN}><span>ابـــدأ الآن</span><Dm /></a>
          <p className="end__note">علاقات المحاميين: lawyers@bynh.sa · <a href="/service-provider-agreement/">اتفاقية الاستخدام (مزود الخدمة)</a></p>
          <div className="cc__dev" aria-hidden="true"><Dev src="/assets/img/lawyer-screen.jpg?v=1" alt="" /></div>
        </div>
      </section>
    </>
  );
}
