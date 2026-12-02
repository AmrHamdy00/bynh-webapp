import Frame from '@/components/design/Frame';
import PageJsonLd from '@/components/PageJsonLd';
import { postHref, arDate } from '@/components/PostCard';
import { HOME_BEFORE_BLOG, HOME_AFTER_BLOG, DOCK } from '@/components/design/markup';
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
        <p class="post__meta"><time datetime="${esc(p.date)}">${esc(arDate(p.date))}</time><span>فريق بيّنــه</span></p>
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
      <a class="btn btn--ghost" href="${BLOG}"><span>المزيد من مقالات بيّنــه</span></a>
    </header>
    <div class="posts">${cards}
    </div>
  </div>
</section>
`;
}

/**
 * Homepage: the new design, rendered as its own HTML (components/design/markup.ts) so the design's scroll engine
 * (public/assets/js/main.js, plus Lenis via scroll.js and the 3D hero it loads) can drive it directly.
 */
export default async function Home() {
  const latest = (await getAllPosts()).slice(0, 3);
  return (
    <Frame
      current="/"
      html={HOME_BEFORE_BLOG + blogSection(latest) + HOME_AFTER_BLOG}
      scripts={['main.js']}
      before={<><link rel="preload" as="image" href="/assets/img/app-phones.webp?v=4" /><PageJsonLd path="/" /></>}
      after={<div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: DOCK }} />}
    />
  );
}
