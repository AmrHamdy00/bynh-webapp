import { Nav, Footer } from '@/components/Chrome';
import HomeScripts from '@/components/home/HomeScripts';
import PageJsonLd from '@/components/PageJsonLd';
import { postHref, arDate } from '@/components/PostCard';
import { BEFORE_BLOG, AFTER_BLOG } from '@/components/home/markup';
import { getAllPosts, type PostLite } from '@/lib/posts';
import { pageMeta } from '@/lib/seo';

export const generateMetadata = () => pageMeta('/');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const BLOG = '/المدونة/';

/** The homepage's blog section, in the design's markup, filled with the three latest posts. */
function blogSection(posts: PostLite[]) {
  const cards = posts.map((p) => `
      <a class="post" href="${esc(postHref(p.slug))}">
        <div class="post__img">${p.imageSmall ? `<img src="${esc(p.imageSmall)}" width="705" height="570" loading="lazy" decoding="async" alt="${esc(p.title)}">` : ''}</div>
        <p class="post__meta"><time datetime="${esc(p.date)}">${esc(arDate(p.date))}</time><span>فريق بينه</span></p>
        <h3>${esc(p.title)}</h3>
        <p class="post__ex">${esc(p.excerpt)}</p>
      </a>`).join('');
  return `
<section class="blog" id="blog">
  <div class="wrap">
    <header class="head head--split">
      <div>
        <p class="kicker"><i class="dm" aria-hidden="true"></i>المدونة</p>
        <h2 class="display">المدونة</h2>
      </div>
      <a class="btn btn--ghost" href="${BLOG}"><span>المزيد من مقالات بينه</span></a>
    </header>
    <div class="posts">${cards}
    </div>
  </div>
</section>
`;
}

/**
 * Homepage: the new design, rendered as its own HTML (components/home/markup.ts) so the design's scroll engine
 * (public/assets/js/main.js, plus Lenis and the 3D hero it loads) can drive it directly.
 */
export default async function Home() {
  const latest = (await getAllPosts()).slice(0, 3);
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      <link rel="preload" as="image" href="/assets/img/app-phones.webp?v=4" />
      <PageJsonLd path="/" />
      <Nav home />
      <main id="main" dangerouslySetInnerHTML={{ __html: BEFORE_BLOG + blogSection(latest) + AFTER_BLOG }} />
      <Footer />
      <HomeScripts />
    </>
  );
}
