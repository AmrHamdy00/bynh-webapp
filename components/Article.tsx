import { getAllPosts, type Post, type PostLite } from '@/lib/posts';
import { withToc, decodeEntities, stripTags } from '@/lib/content';
import { postJsonLd } from '@/lib/post-meta';
import { brandText } from '@/lib/brand';
import Frame from './design/Frame';
import { BLOG, Card, niceDate, readTime, Dm, Ico } from './design/blog';

const APP = 'https://bynh.go.link/1mPkZ';

/** A WordPress post at its original address (bynh.sa/<arabic-slug>/), in the design's post page; the body is the post's HTML as written. */
export default async function Article({ post }: { post: Post }) {
  const all = await getAllPosts();
  // the WordPress body carries its own <h1> (often worded differently from the title) — show it as the page h1, once
  let h1 = post.title;
  const body = post.content.replace(/^([\s\S]{0,800}?)<h1[^>]*>([\s\S]*?)<\/h1>/, (_m, before: string, inner: string) => {
    const t = decodeEntities(stripTags(inner));
    if (t) h1 = t;
    return before;
  });
  const { html, toc } = withToc(body);
  // many posts open with their own cover image inside the content; don't show it twice
  const coverBase = post.image ? post.image.split('/').pop()!.replace(/-\d+x\d+(?=\.\w+$)/, '').replace(/\.\w+$/, '') : '';
  // …or open with a different picture of their own (their real banner): then the featured image (a card thumbnail) is left out
  const opening = body.slice(0, 1500).split(/<h[2-6][\s>]/i)[0];
  const coverInContent = (!!coverBase && post.content.slice(0, 1500).includes(coverBase)) || /<img\b/i.test(opening);
  const shared = (p: PostLite) => p.tags.filter((t) => post.tags.includes(t)).length;
  const related = all.filter((p) => p.id !== post.id).slice(0, 60).sort((a, b) => shared(b) - shared(a)).slice(0, 3);
  const ld = postJsonLd(post);
  const minutes = post.readingMinutes || Math.max(1, Math.round(stripTags(post.content).split(/\s+/).length / 200));

  const share = (
    <>
      <button className="art-btn" type="button" data-copy=""><Ico id="link" /><span data-copy-label="">نسخ الرابط</span></button>
      <a className="art-btn" href={`https://wa.me/?text=${encodeURIComponent(post.title)}`} target="_blank" rel="noopener" data-wa=""><Ico id="wa" /><span>واتساب</span></a>
    </>
  );

  return (
    <Frame current={BLOG} scripts={['site.js', 'blog.js']}
      before={<>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
        <div className="art-progress" aria-hidden="true"><i data-progress=""></i></div>
      </>}>
      <article className="art" data-article="">
        <header className="art-head">
          <div className="wrap">
            <a className="art-back rv" href={BLOG}><Ico id="arrow" />المدونة</a>
            <h1 className="rv" style={{ '--d': 1 } as React.CSSProperties}>{h1}</h1>
            <ul className="art-meta rv" style={{ '--d': 2 } as React.CSSProperties}>
              <li><Ico id="pen" />{brandText(post.authorName || 'فريق بينه')}</li>
              <li><Ico id="calendar" /><time dateTime={post.date}>{niceDate(post.date)}</time></li>
              <li><Ico id="clock" />{readTime(minutes)}</li>
            </ul>
            <div className="art-share rv" style={{ '--d': 3 } as React.CSSProperties} data-share="">{share}</div>
          </div>
        </header>

        <div className="wrap art-grid">
          <div className="art-main">
            <div className="art-body" data-body="">
              {post.image && !coverInContent && <figure><img src={post.image} alt="" fetchPriority="high" decoding="async" /></figure>}
              {/* WordPress content, as authored */}
              <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: html }} />
            </div>
            <div className="art-end">
              <div className="art-share art-share--end" data-share="">
                <p>شارك المقال</p>
                {share}
              </div>
              <aside className="art-cta onink">
                <img src="/assets/img/app-icon.png" width={96} height={96} alt="" loading="lazy" decoding="async" />
                <div><h2>وش تنتظر؟</h2><p>حمّل التطبيق الآن</p></div>
                <a className="btn btn--lg" href={APP}><span>تحميل التطبيق</span><Dm /></a>
              </aside>
            </div>
          </div>
          {toc.length >= 2 && (
            <aside className="art-side">
              <details className="art-toc" open data-toc="">
                <summary><Ico id="list" /><span>محتويات المقال</span><Ico id="down" className="art-toc__v" /></summary>
                <ol>{toc.map((t) => <li key={t.id} className="lv2"><a href={`#${t.id}`}>{t.text}</a></li>)}</ol>
              </details>
            </aside>
          )}
        </div>
      </article>

      <section className="art-rel">
        <div className="wrap">
          <header className="art-rel__head">
            <h2 className="display rv">مقالات ذات صلة</h2>
            <a className="btn btn--ghost rv" href={BLOG}><span>كل المقالات</span></a>
          </header>
          <ul className="bl-grid">{related.map((p) => <Card key={p.id} p={p} />)}</ul>
        </div>
      </section>
    </Frame>
  );
}
