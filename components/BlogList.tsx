import { getAllPosts, getTags, PER_PAGE } from '@/lib/posts';
import PostCard, { postHref, arDate } from './PostCard';
import BlogFilter from './BlogFilter';
import Shell from './Shell';
import PageJsonLd from './PageJsonLd';
import { Crumbs, CloseCall, Dm, Ico } from './inner/ui';

export const BLOG = '/المدونة/';
const pageHref = (n: number) => (n === 1 ? BLOG : `${BLOG}page/${n}/`);

/** /المدونة/ and /المدونة/page/N/ — static pages built from the WordPress REST API. */
export default async function BlogList({ page }: { page: number }) {
  const [posts, tags] = await Promise.all([getAllPosts(), getTags()]);
  const pages = Math.ceil(posts.length / PER_PAGE);
  const slice = posts.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const feat = page === 1 ? slice[0] : null;
  const grid = feat ? slice.slice(1) : slice;
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n <= 2 || n >= pages - 1 || Math.abs(n - page) <= 1);

  return (
    <Shell current={BLOG}>
      <PageJsonLd path="/المدونة/" />
      <section className="ph ph--blog">
        <div className="wrap">
          <div className="ph__copy">
            <Crumbs items={page > 1 ? [['المدونة', BLOG], `صفحة ${page}`] : ['المدونة']} />
            <p className="kicker"><Dm />المدونة</p>
            <h1 className="ph__h">المدونـــــــة</h1>
            <div className="ph__p"><p>تطبيق بينه يقدم خدمة الاستشارات القانونية عبر ربط العملاء مع نخبة من المحامين المرخصين، بينه #درعك_وأمانك_القانوني</p></div>
          </div>
          <BlogFilter tags={tags} />
        </div>
      </section>
      <section className="blist">
        <div className="wrap" id="blogServer">
          {feat && (
            <div id="featured">
              <a className="feat" href={postHref(feat.slug)}>
                <span className="img">{feat.image && <img src={feat.image} alt="" />}</span>
                <span className="ft-tx">
                  <span className="kicker"><Dm />أحدث مقال</span>
                  <span className="post__meta"><time dateTime={feat.date}>{arDate(feat.date)}</time><span>فريق بينه</span></span>
                  <h2>{feat.title}</h2>
                  <p>{feat.excerpt}</p>
                  <span className="textlink"><span>اقرأ المقال</span><Ico id="arrow" /></span>
                </span>
              </a>
            </div>
          )}
          <div className="list-head" id="list"><h2>جميع المقالات</h2><span>{posts.length} مقال</span></div>
          <div className="posts">{grid.map((p) => <PostCard key={p.id} p={p} />)}</div>
          <nav className="pager" aria-label="الصفحات">
            {page > 1 && <a href={pageHref(page - 1)} rel="prev">السابق</a>}
            {nums.map((n, i) => (
              <span key={n} style={{ display: 'contents' }}>
                {i > 0 && n - nums[i - 1] > 1 && <span className="gap">…</span>}
                {n === page ? <span aria-current="page">{n}</span> : <a href={pageHref(n)}>{n}</a>}
              </span>
            ))}
            {page < pages && <a href={pageHref(page + 1)} rel="next">التالي</a>}
          </nav>
        </div>
      </section>
      <CloseCall title="للحصول على استشارة قانونية متخصصة" text="حمّل تطبيق بينه الآن أو قم بزيارة الموقع الإلكتروني وتواصل مع محامٍ مختص." />
    </Shell>
  );
}
