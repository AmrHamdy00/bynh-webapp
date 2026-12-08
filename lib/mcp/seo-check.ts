/**
 * SEO checks for one article, as the site actually renders it (same fallbacks as lib/post-meta.ts): the effective
 * title and description, the body's structure, links and images, and a list of issues with a suggested fix.
 * Pure functions: no database, so they are cheap to run over every article for a site-wide audit.
 */
import type { Seo } from '@/lib/db/schema';
import { stripTags, decodeEntities } from '@/lib/content';

export type Issue = { code: string; severity: 'high' | 'medium' | 'low'; message: string; fix: string };

/** Lengths Google shows without cutting off (characters; Arabic glyphs are narrow, so these are a little generous). */
export const LIMITS = { titleMin: 25, titleMax: 65, descMin: 70, descMax: 160, words: 300, internalLinks: 2 };

export const effectiveTitle = (title: string, seo: Seo) => seo.title || `${title} | بينه`;
export const effectiveDescription = (excerpt: string, seo: Seo) => seo.description || excerpt.slice(0, 160);

const OWN = /^(?:https?:\/\/(?:www\.)?bynh\.sa)?\//i;

/** The page's h1 as components/Article.tsx renders it: the body's own first h1 (lifted to the top), else the title. */
export function pageH1(title: string, html: string) {
  let h1 = title;
  const body = html.replace(/^([\s\S]{0,800}?)<h1[^>]*>([\s\S]*?)<\/h1>/, (_m, before: string, inner: string) => {
    const t = decodeEntities(stripTags(inner));
    if (t) h1 = t;
    return before;
  });
  return { h1, body };
}

export function bodyStats(html: string) {
  const text = decodeEntities(stripTags(html));
  const words = text ? text.split(/\s+/).length : 0;
  const heads = [...html.matchAll(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({ level: Number(m[1]), text: decodeEntities(stripTags(m[2])).slice(0, 140) }));
  const links = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], text: decodeEntities(stripTags(m[2])).slice(0, 80) }));
  const internal = links.filter((l) => OWN.test(l.href) && !/\/wp-content\//.test(l.href))
    .map((l) => { let p = l.href.replace(/^https?:\/\/(?:www\.)?bynh\.sa/i, ''); try { p = decodeURIComponent(p); } catch {} return { path: p, text: l.text }; });
  const external = links.filter((l) => /^https?:\/\//i.test(l.href) && !OWN.test(l.href)).length;
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const noAlt = imgs.filter((t) => !/\balt="[^"]+"/i.test(t)).length;
  return { words, headings: heads, internalLinks: internal, externalLinks: external, images: imgs.length, imagesWithoutAlt: noAlt };
}

export function checkArticle(p: { title: string; slug: string; excerpt: string; content: string; seo: Seo; status: string }) {
  const seo = p.seo || {};
  const title = effectiveTitle(p.title, seo);
  const description = effectiveDescription(p.excerpt, seo);
  const { h1, body } = pageH1(p.title, p.content);
  const b = bodyStats(body);   // the body as shown, without the h1 the page lifts to the top
  const issues: Issue[] = [];
  const add = (code: string, severity: Issue['severity'], message: string, fix: string) => issues.push({ code, severity, message, fix });

  if (!seo.title) add('title_default', 'low', 'No SEO title of its own: Google sees the article title plus "| بينه".', 'Write an SEO title with the main search phrase first, ending with "| بينه".');
  if (title.length > LIMITS.titleMax) add('title_long', 'medium', `SEO title is ${title.length} characters; Google cuts it off after about ${LIMITS.titleMax}.`, 'Shorten it, keeping the main search phrase at the start.');
  if (title.length < LIMITS.titleMin) add('title_short', 'low', `SEO title is only ${title.length} characters.`, 'Add the topic and a reason to click.');
  if (!seo.description) add('description_missing', 'high', 'No meta description: Google shows the start of the excerpt or picks text itself.', `Write one of ${LIMITS.descMin}-${LIMITS.descMax} characters that answers the searcher's question.`);
  else if (description.length > LIMITS.descMax) add('description_long', 'medium', `Meta description is ${description.length} characters; Google cuts it off after about ${LIMITS.descMax}.`, 'Shorten it; keep the main point and the call to action in the first 150 characters.');
  else if (description.length < LIMITS.descMin) add('description_short', 'low', `Meta description is only ${description.length} characters.`, 'Expand it to say what the reader gets.');
  if (p.status === 'published' && /noindex/i.test(seo.robots || '')) add('noindex', 'high', 'The article is published but tells search engines not to index it.', 'If it should rank, remove noindex in the dashboard (a person must decide: it may be on purpose).');
  if (seo.canonical && !seo.canonical.includes(p.slug) && !seo.canonical.includes(encodeURIComponent(p.slug)))
    add('canonical_elsewhere', 'medium', `The canonical points to another page (${seo.canonical}), so this one will not rank.`, 'Check that this is intended; a person must change it.');
  if (b.headings.some((h) => h.level === 1)) add('extra_h1', 'medium', 'The page has more than one h1.', 'Turn the extra h1 in the body into an h2.');
  if (!b.headings.some((h) => h.level === 2)) add('no_h2', 'medium', 'No h2 sections: hard to skim and to win featured snippets.', 'Split the article into sections with question-style h2 headings.');
  if (b.words < LIMITS.words) add('thin', 'medium', `Only ${b.words} words.`, 'Expand with the questions people search for on this topic.');
  if (b.internalLinks.length < LIMITS.internalLinks) add('few_internal_links', 'medium', `${b.internalLinks.length} links to other bynh.sa pages.`, 'Link 2-5 related articles or service pages (use search_article_text to find them).');
  if (b.imagesWithoutAlt) add('images_no_alt', 'low', `${b.imagesWithoutAlt} of ${b.images} images have no alt text.`, 'Describe each image in Arabic in the article editor.');
  if (seo.focusKeyword && !title.includes(seo.focusKeyword) && !description.includes(seo.focusKeyword))
    add('keyword_missing', 'medium', `The focus phrase "${seo.focusKeyword}" is in neither the SEO title nor the description.`, 'Use it naturally in both.');

  const order = { high: 0, medium: 1, low: 2 };
  issues.sort((a, z) => order[a.severity] - order[z.severity]);
  return { h1, title, description, stats: b, issues };
}
