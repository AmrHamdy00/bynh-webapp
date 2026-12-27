import 'server-only';
import { eq } from 'drizzle-orm';
import { db, schema as s } from './db';
import { SITE_URL, encPath, postPath, stripTags } from './content';
import { trackingCode } from './landing-tools';

/**
 * Campaign pages (dashboard → صفحات الحملات): an admin's own HTML served as is at /<slug>/, without the site's design,
 * plus tracking snippets and social-sharing tags. The HTML may contain scripts, so only the admin role can write it, and
 * it is only ever rendered on the public host, never on the dashboard's.
 */
type Page = typeof s.landingPages.$inferSelect;
const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const insertAt = (t: string, i: number, x: string) => (x ? `${t.slice(0, i)}\n${x}\n${t.slice(i)}` : t);

/** The finished document. `html` is either the body's content, or a full document whose own title and tags are kept. */
export function renderLanding(p: Page, preview = false): string {
  let doc = p.html;
  if (!/<html[\s>]/i.test(doc)) doc = /<body[\s>]/i.test(doc) ? `<html lang="ar" dir="rtl"><head></head>${doc}</html>` : `<html lang="ar" dir="rtl"><head></head><body>${doc}</body></html>`;
  if (!/^\s*<!doctype/i.test(doc)) doc = `<!DOCTYPE html>\n${doc}`;
  if (!/<head(\s[^>]*)?>/i.test(doc)) doc = doc.replace(/<html[^>]*>/i, (m) => `${m}<head></head>`);

  const open = /<head(\s[^>]*)?>/i.exec(doc)!;
  const close = doc.slice(open.index).search(/<\/head\s*>/i);
  const own = close < 0 ? '' : doc.slice(open.index, open.index + close);   // what the document's head already has
  const url = SITE_URL + encPath(postPath(p.slug));
  const image = p.ogImage && URL.canParse(p.ogImage, SITE_URL) ? new URL(p.ogImage, SITE_URL).href : '';
  const tag = (has: RegExp, html: string) => (html && !has.test(own) ? html : '');
  const code = trackingCode(p.tracking);
  const top = [
    tag(/<meta[^>]+charset/i, '<meta charset="utf-8">'),
    tag(/name=["']?viewport/i, '<meta name="viewport" content="width=device-width, initial-scale=1">'),
    tag(/<title[\s>]/i, `<title>${esc(p.title)}</title>`),
    tag(/name=["']?description/i, p.description && `<meta name="description" content="${esc(p.description)}">`),
    tag(/rel=["']?canonical/i, `<link rel="canonical" href="${esc(url)}">`),
    tag(/rel=["']?(shortcut )?icon/i, '<link rel="icon" href="/img/mark.png">'),
    tag(/property=["']?og:title/i, `<meta property="og:title" content="${esc(p.title)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(url)}">`),
    tag(/property=["']?og:description/i, p.description && `<meta property="og:description" content="${esc(p.description)}">`),
    tag(/property=["']?og:image/i, image && `<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary_large_image">`),
    code.head,
  ].filter(Boolean).join('\n');

  // from the end of the document to its start, so earlier positions stay valid
  const end = [...doc.matchAll(/<\/body\s*>/gi)].pop()?.index ?? -1;
  const tail = [p.bodyCode, preview ? '' : '<script src="/assets/js/landing.js" defer></script>'].filter(Boolean).join('\n');
  doc = insertAt(doc, end < 0 ? doc.length : end, tail);
  if (close >= 0) {
    const after = open.index + close;
    const body = /<body[^>]*>/i.exec(doc.slice(after));
    if (body) doc = insertAt(doc, after + body.index + body[0].length, code.body);
    doc = insertAt(doc, after, p.headCode);
  } else doc = insertAt(doc, open.index + open[0].length, p.headCode);   // no </head>: browsers accept it, so do we
  return insertAt(doc, open.index + open[0].length, top);
}

export async function landingResponse(id: number, preview = false): Promise<Response> {
  const [p] = Number.isInteger(id) ? await db.select().from(s.landingPages).where(eq(s.landingPages.id, id)).limit(1) : [];
  if (!p || (!preview && p.status !== 'published')) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return new Response(renderLanding(p, preview), { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    // nginx / the CDN keep it a minute (campaign traffic never reaches the database); browsers always ask again
    'Cache-Control': preview ? 'private, no-store' : 'public, max-age=0, s-maxage=60',
    ...(preview || !p.indexable ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
  } });
}

export const looksEmpty = (html: string) => !stripTags(html) && !/<(img|video|iframe|script|svg|picture)\b/i.test(html);
