/** Pieces shared by the blog list and the post pages, in the design's markup (main.css: .bl-*, .art-*). */
import type { PostLite } from '@/lib/posts';

export const BLOG = '/المدونة/';
export const postHref = (slug: string) => `/${slug}/`;

const DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const ar = (n: number | string) => String(n).replace(/\d/g, (c) => DIGITS[+c]);
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** "2026-11-23" → "٢٣ نوفمبر ٢٠٢٦" (the design's date, same on server and in blog.js) */
export const niceDate = (iso: string) => { const [y, m, d] = iso.split('-'); return `${ar(+d)} ${MONTHS[+m - 1]} ${ar(y)}`; };
/** Arabic counts its minutes four ways. */
export const readTime = (n: number) => (n <= 1 ? 'دقيقة واحدة قراءة' : n === 2 ? 'دقيقتان قراءة' : `${ar(n)} ${n <= 10 ? 'دقائق' : 'دقيقة'} قراءة`);
export const countPosts = (n: number) => (n === 0 ? 'لا توجد مقالات' : n === 1 ? 'مقال واحد' : n === 2 ? 'مقالان' : `${ar(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'مقالات' : 'مقالاً'}`);

export function Meta({ p }: { p: Pick<PostLite, 'date' | 'minutes'> }) {
  return <p className="bl-meta"><time dateTime={p.date}>{niceDate(p.date)}</time>{p.minutes ? <span>{readTime(p.minutes)}</span> : null}</p>;
}

/** The design's blog card (tools/blog_pages.py `card`, blog.js `card`). */
export function Card({ p, rv = true }: { p: PostLite; rv?: boolean }) {
  return (
    <li className={`bl-item${rv ? ' rv' : ''}`}>
      <a className="bl-card" href={postHref(p.slug)}>
        <div className="bl-card__img">
          {p.imageSmall ? <img src={p.imageSmall} width={1000} height={808} alt="" loading="lazy" decoding="async" /> : <span className="bl-noimg" aria-hidden="true"></span>}
        </div>
        <div className="bl-card__body">
          <h3>{p.title}</h3>
          <p>{p.excerpt}</p>
          <Meta p={p} />
        </div>
      </a>
    </li>
  );
}

export const Ico = ({ id, className }: { id: string; className?: string }) => <svg className={className} aria-hidden="true"><use href={`#i-${id}`} /></svg>;
export const Dm = () => <i className="dm" aria-hidden="true"></i>;
