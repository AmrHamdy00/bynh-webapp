import { getAllPosts, PER_PAGE } from '@/lib/posts';
import Frame from './design/Frame';
import PageJsonLd from './PageJsonLd';
import { BLOG, Card, Meta, postHref, ar, countPosts, Dm, Ico } from './design/blog';

export { BLOG };
const pageHref = (n: number) => (n === 1 ? BLOG : `${BLOG}page/${n}/`);

/**
 * /المدونة/ and /المدونة/page/N/ in the design (its blog page: search, year chips, load more — public/assets/js/blog.js
 * over /blog-posts.json). Each numbered page lists the same 25 posts as WordPress did, so crawled pages keep their links.
 */
export default async function BlogList({ page }: { page: number }) {
  const posts = await getAllPosts();
  const pages = Math.ceil(posts.length / PER_PAGE);
  const slice = posts.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const first = page === 1 ? slice[0] : null;
  const grid = first ? slice.slice(1) : slice;
  const years = new Map<string, number>();
  for (const p of posts) years.set(p.date.slice(0, 4), (years.get(p.date.slice(0, 4)) || 0) + 1);
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n <= 2 || n >= pages - 1 || Math.abs(n - page) <= 1);

  const pager = (
    <nav className={`bl-pager${page === 1 ? ' bl-pager--first' : ''}`} aria-label="صفحات المدونة">
      {page > 1 && <a href={pageHref(page - 1)} rel="prev">السابق</a>}
      {nums.map((n, i) => (
        <span key={n} style={{ display: 'contents' }}>
          {i > 0 && n - nums[i - 1] > 1 && <span className="gap">…</span>}
          {n === page ? <span aria-current="page">{ar(n)}</span> : <a href={pageHref(n)}>{ar(n)}</a>}
        </span>
      ))}
      {page < pages && <a href={pageHref(page + 1)} rel="next">التالي</a>}
    </nav>
  );

  return (
    <Frame current={BLOG} scripts={['site.js', 'blog.js']} before={<PageJsonLd path="/المدونة/" />}>
      <section className="bl-hero">
        <div className="wrap">
          <p className="kicker rv"><Dm />{countPosts(posts.length)} من فريق بيّنــه</p>
          <h1 className="rv" style={{ '--d': 1 } as React.CSSProperties}>المدونـــــــة<span className="dot"></span></h1>
          {page === 1 && (
            <form className="bl-search rv" style={{ '--d': 2 } as React.CSSProperties} role="search" data-search="">
              <label className="bl-sr" htmlFor="bl-q">ابحث في المدونة</label>
              <Ico id="search" />
              <input id="bl-q" name="q" type="search" placeholder="ابحث في المقالات" autoComplete="off" enterKeyHint="search" spellCheck={false} />
              <button className="bl-search__x" type="button" data-clear="" hidden aria-label="مسح البحث"><Ico id="x" /></button>
            </form>
          )}
        </div>
      </section>

      {first && (
        <section className="bl-top" data-featured="">
          <div className="wrap">
            <div className="rv">
              <a className="bl-feat" href={postHref(first.slug)}>
                <div className="bl-feat__img">{first.image ? <img src={first.image} width={1000} height={808} alt="" fetchPriority="high" decoding="async" /> : <span className="bl-noimg" aria-hidden="true"></span>}</div>
                <div className="bl-feat__body">
                  <p className="bl-feat__k"><Dm />أحدث مقال</p>
                  <h2>{first.title}</h2>
                  <p>{first.excerpt}</p>
                  <Meta p={first} />
                  <span className="btn"><span>اقرأ المقال</span><Dm /></span>
                </div>
              </a>
            </div>
          </div>
        </section>
      )}

      <section className="bl-all" id="posts">
        <div className="wrap">
          <div className="bl-bar">
            <h2 className="display rv">{page === 1 ? 'كل المقالات' : `كل المقالات · صفحة ${ar(page)}`}</h2>
            {page === 1 && (
              <div className="bl-chips rv" style={{ '--d': 1 } as React.CSSProperties} role="group" aria-label="تصفية المقالات حسب السنة" data-chips="">
                <button className="bl-chip" type="button" aria-pressed="true" data-year="">الكل<span>{ar(posts.length)}</span></button>
                {[...years].sort((a, b) => b[0].localeCompare(a[0])).map(([y, c]) => (
                  <button key={y} className="bl-chip" type="button" aria-pressed="false" data-year={y}>{ar(y)}<span>{ar(c)}</span></button>
                ))}
              </div>
            )}
          </div>
          {page === 1 ? (
            <>
              <p className="bl-count" data-count="" aria-live="polite"></p>
              <ul className="bl-grid" data-posts="" data-first={first?.slug} data-per={PER_PAGE - 1} data-total={posts.length} data-src="/blog-posts.json" data-root="/">
                {grid.map((p) => <Card key={p.id} p={p} />)}
              </ul>
              <div className="bl-empty" data-empty="" hidden>
                <p>لا توجد مقالات مطابقة لبحثك.</p>
                <button className="btn btn--ghost" type="button" data-reset=""><span>عرض كل المقالات</span></button>
              </div>
              <div className="bl-more" data-more="">
                <button className="btn btn--lg btn--ghost" type="button"><span>عرض المزيد</span><Ico id="down" /></button>
                <p data-shown=""></p>
              </div>
            </>
          ) : (
            <ul className="bl-grid">{grid.map((p) => <Card key={p.id} p={p} />)}</ul>
          )}
          {pager}
        </div>
      </section>
    </Frame>
  );
}
