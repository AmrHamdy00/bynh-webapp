import Behaviors from '@/components/Behaviors';
import Tracker from '@/components/Tracker';
import Shell from '@/components/Shell';
import { Sprite } from '@/components/Chrome';
import { PageHero, Dm } from '@/components/inner/ui';
import './(site)/(inner)/inner.css';

export default function NotFound() {
  return (
    <>
    <link rel="stylesheet" href="/assets/css/main.css?v=38" precedence="base" />
    <Sprite />
    <Shell>
      <span data-notfound hidden />
      <PageHero crumbs={['404']} kicker="404" title="الصفحة غير موجودة." actions={<>
        <a className="btn btn--lg" href="/"><span>الرئيسية</span><Dm /></a>
        <a className="btn btn--lg btn--ghost" href="/المدونة/"><span>المدونة</span></a>
      </>} />
    </Shell>
    <Behaviors />
    <Tracker notFound />
    </>
  );
}
