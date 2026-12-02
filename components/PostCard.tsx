import type { PostLite as Post } from '@/lib/posts';

export const postHref = (slug: string) => `/${slug}/`;

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** "2026-11-23" → "23 نوفمبر 2026" (fixed names, so server and browser render the same text). */
export const arDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : iso;
};

/** Blog card in the new design (.post in public/assets/css/main.css). */
export default function PostCard({ p }: { p: Pick<Post, 'slug' | 'date' | 'title' | 'excerpt' | 'imageSmall'> }) {
  return (
    <a className="post" href={postHref(p.slug)}>
      <div className="post__img">
        {p.imageSmall
          ? <img src={p.imageSmall} alt="" loading="lazy" decoding="async" width={705} height={570} />
          : <span className="post__noimg"><img src="/assets/img/app-icon.png" alt="" width={56} height={56} /></span>}
      </div>
      <p className="post__meta"><time dateTime={p.date}>{arDate(p.date)}</time><span>فريق بيّنــه</span></p>
      <h3>{p.title}</h3>
      <p className="post__ex">{p.excerpt}</p>
    </a>
  );
}
