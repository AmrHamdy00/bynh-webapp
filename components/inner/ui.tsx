/**
 * Building blocks for the inner pages, in the homepage design's language (public/assets/css/main.css + inner.css):
 * diamond kickers, the serif display face, white and teal sections, airy cards, a phone frame and the closing call.
 * Copy passed in stays verbatim from bynh.sa.
 */
import type { ReactNode } from 'react';

export const APP = 'https://bynh.go.link/1mPkZ';

export const Dm = () => <i className="dm" aria-hidden="true"></i>;
export const Ico = ({ id }: { id: string }) => <svg aria-hidden="true"><use href={`#i-${id}`} /></svg>;

export function Crumbs({ items }: { items: (string | [string, string])[] }) {
  return (
    <nav className="crumbs" aria-label="مسار التنقل">
      <a href="/">الرئيسية</a>
      {items.map((it, i) => (
        <span key={i} style={{ display: 'contents' }}>
          <span aria-hidden="true">/</span>
          {typeof it === 'string' ? <span>{it}</span> : <a href={it[1]}>{it[0]}</a>}
        </span>
      ))}
    </nav>
  );
}

/** Page opening: crumbs, kicker, the h1 in the display face, the intro, actions; with a visual it splits in two. */
export function PageHero({ crumbs, kicker, title, children, actions, visual, small, h1 }: {
  /** h1: when the live site's h1 is the short label (e.g. "من نحن"), it becomes the kicker and the big title a <p> */
  h1?: string;
  crumbs: (string | [string, string])[]; kicker?: string; title: ReactNode; children?: ReactNode; actions?: ReactNode; visual?: ReactNode; small?: boolean;
}) {
  return (
    <section className={`ph${visual ? ' ph--split' : ''}${small ? ' ph--small' : ''}`}>
      <div className="wrap">
        <div className="ph__copy">
          <Crumbs items={crumbs} />
          {h1 ? <h1 className="kicker"><Dm />{h1}</h1> : kicker && <p className="kicker"><Dm />{kicker}</p>}
          {h1 ? <p className="ph__h">{title}</p> : <h1 className="ph__h">{title}</h1>}
          {children && <div className="ph__p">{children}</div>}
          {actions && <div className="ph__cta">{actions}</div>}
        </div>
        {visual && <div className="ph__show">{visual}</div>}
      </div>
    </section>
  );
}

/** Section heading: kicker, display title, optional intro. */
export function Head({ kicker, title, lede, center, as: Tag = 'h2' }: { kicker?: string; title: ReactNode; lede?: ReactNode; center?: boolean; as?: 'h2' | 'h3' }) {
  return (
    <header className={`head ${center ? 'head--center' : 'head--split'}`}>
      <div>
        {kicker && <p className="kicker"><Dm />{kicker}</p>}
        <Tag className="display">{title}</Tag>
      </div>
      {lede && <div className="lede">{lede}</div>}
    </header>
  );
}

export function Card({ icon, title, children, tone, n }: { icon?: string; title: ReactNode; children?: ReactNode; tone?: 'flat' | 'ink'; n?: string }) {
  return (
    <article className={`ic${tone ? ` ic--${tone}` : ''}`}>
      <div className="ic__top">{icon && <span className="ic__i"><Ico id={icon} /></span>}{n && <span className="ic__n">{n}</span>}</div>
      <h3>{title}</h3>
      {children}
    </article>
  );
}

/** A phone frame around an app screenshot (the lawyers' banner phone from the homepage). */
export function Dev({ src, alt, w = 786, h = 1704 }: { src: string; alt: string; w?: number; h?: number }) {
  return (
    <div className="dev">
      <div className="dev__screen">
        <img src={src} width={w} height={h} alt={alt} loading="lazy" decoding="async" />
        <i className="dev__isle" aria-hidden="true"></i>
      </div>
    </div>
  );
}

/** The deep-teal stage the visuals stand on. */
export function Stage({ children, tall }: { children: ReactNode; tall?: boolean }) {
  return <div className={`stage2${tall ? ' stage2--tall' : ''}`}><i className="stage2__rays" aria-hidden="true"></i>{children}</div>;
}

/** Text beside a visual; numbered when n is given. */
export function Duo({ n, kicker, title, children, visual, flip }: { n?: string; kicker?: string; title: ReactNode; children: ReactNode; visual: ReactNode; flip?: boolean }) {
  return (
    <div className={`duo${flip ? ' duo--flip' : ''}`}>
      <div className="duo__tx">
        {n && <span className="duo__n">{n}</span>}
        {kicker && <p className="kicker"><Dm />{kicker}</p>}
        <h2 className="duo__h">{title}</h2>
        {children}
      </div>
      <div className="duo__vis">{visual}</div>
    </div>
  );
}

/** Closing call in the homepage's style: app icon, headline, line, button, on deep teal. */
export function CloseCall({ title = 'حمل تطبيق بيّنــه', text, href = APP, label = 'حمل تطبيق بيّنــه', note = '#درعك_وأمانك_القانوني', phones = true }: {
  title?: ReactNode; text?: ReactNode; href?: string; label?: string; note?: string | null; phones?: boolean;
}) {
  return (
    <section className="end deep cc">
      <div className="wrap">
        <img className="end__icon" src="/assets/img/app-icon.png" width={96} height={96} alt="" loading="lazy" decoding="async" />
        <h2 className="cc__h">{title}</h2>
        {text && <p className="cc__p">{text}</p>}
        <a className="btn btn--xl" href={href}><span>{label}</span><Dm /></a>
        {note && <p className="end__note">{note}</p>}
        {phones && <div className="end__phones" aria-hidden="true"><img src="/assets/img/app-phones.webp?v=4" width={959} height={1000} alt="" loading="lazy" decoding="async" /></div>}
      </div>
    </section>
  );
}
