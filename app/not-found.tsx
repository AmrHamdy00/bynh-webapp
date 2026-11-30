import Behaviors from '@/components/Behaviors';
import Tracker from '@/components/Tracker';
import Shell from '@/components/Shell';
import { Sprite } from '@/components/Chrome';
import './(site)/(inner)/inner.css';

export default function NotFound() {
  return (
    <>
    <link rel="stylesheet" href="/assets/css/main.css?v=37" precedence="base" />
    <Sprite />
    <Shell>
      <section className="phero" data-notfound style={{ paddingBlock: 'clamp(80px,10vw,140px)' }}>
        <div className="wrap">
          <h1 className="h1">404</h1>
          <p className="sub">الصفحة غير موجودة.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 28, flexWrap: 'wrap' }}>
            <a className="btn btn-p" href="/">الرئيسية</a>
            <a className="btn btn-s" href="/المدونة/">المدونة</a>
          </div>
        </div>
      </section>
    </Shell>
    <Behaviors />
    <Tracker notFound />
    </>
  );
}
