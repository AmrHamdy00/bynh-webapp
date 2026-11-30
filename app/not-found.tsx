import Tracker from '@/components/Tracker';
import Shell from '@/components/Shell';
import { Sprite, SiteCss } from '@/components/Chrome';
import { PageHero, Dm } from '@/components/inner/ui';
import './(site)/(inner)/inner.css';

export default function NotFound() {
  return (
    <>
    <SiteCss />
    <Sprite />
    <Shell>
      <span data-notfound hidden />
      <PageHero crumbs={['404']} kicker="404" title="الصفحة غير موجودة." actions={<>
        <a className="btn btn--lg" href="/"><span>الرئيسية</span><Dm /></a>
        <a className="btn btn--lg btn--ghost" href="/المدونة/"><span>المدونة</span></a>
      </>} />
    </Shell>
    <Tracker notFound />
    </>
  );
}
