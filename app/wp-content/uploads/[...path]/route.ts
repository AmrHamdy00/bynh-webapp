/**
 * Serves uploaded media from the S3 bucket (lib/s3.ts) at the same addresses WordPress used
 * (/wp-content/uploads/YYYY/MM/file.ext), so links in articles and Google Images keep working. nginx caches the answers.
 * MEDIA_FALLBACK_ORIGIN (e.g. https://bynh.sa): only until the old files are copied to the bucket — a file the bucket
 * doesn't have is redirected there.
 */
import { UPLOADS, getObject, headObject, mediaType } from '@/lib/s3';
import { WEBP_SOURCE } from '@/lib/webp';

type Ctx = { params: Promise<{ path: string[] }> };
const NO_STORE = { 'Cache-Control': 'no-store' };
const notFound = () => new Response('Not found', { status: 404, headers: NO_STORE });

const headers = (key: string, o: { ContentType?: string; ContentLength?: number; ETag?: string; LastModified?: Date }) => {
  const h = new Headers({
    'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'",
  });
  h.set('Content-Type', mediaType(key)!);
  if (o.ContentLength != null) h.set('Content-Length', String(o.ContentLength));
  if (o.ETag) h.set('ETag', o.ETag);
  if (o.LastModified) h.set('Last-Modified', o.LastModified.toUTCString());
  return h;
};

/** Finds the file (its WebP copy first, for browsers that accept it) and hands it to `answer`. */
async function serve(req: Request, { params }: Ctx, answer: (key: string) => Promise<Response | null>) {
  const parts = (await params).path.map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts.some((p) => !p || p === '.' || p === '..' || /[\0/\\]/.test(p))) return notFound();
  const key = UPLOADS + parts.join('/');
  if (!mediaType(key)) return notFound();
  const hasCopy = WEBP_SOURCE.test(key);
  let failed = false;
  try {
    const r = (hasCopy && (req.headers.get('accept') || '').includes('image/webp') ? await answer(`${key}.webp`) : null) ?? await answer(key);
    if (r) { if (hasCopy) r.headers.set('Vary', 'Accept'); return r; }
  } catch (e) { failed = true; console.error(`media: S3 error for ${key}:`, (e as Error).name, (e as Error).message); }
  const origin = process.env.MEDIA_FALLBACK_ORIGIN;
  if (origin) return new Response(null, { status: 302, headers: { ...NO_STORE, Location: `${origin.replace(/\/$/, '')}/${UPLOADS}${parts.map(encodeURIComponent).join('/')}` } });
  return failed ? new Response('Media storage unavailable', { status: 502, headers: NO_STORE }) : notFound();
}

export const GET = (req: Request, ctx: Ctx) => serve(req, ctx, async (key) => {
  const o = await getObject(key, { range: req.headers.get('range') || undefined, ifNoneMatch: req.headers.get('if-none-match') || undefined });
  if (!o) return null;
  if (o === 'unchanged') return new Response(null, { status: 304, headers: headers(key, { ETag: req.headers.get('if-none-match')! }) });
  if (o === 'bad-range') return new Response(null, { status: 416, headers: NO_STORE });
  const h = headers(key, o);
  if (o.ContentRange) h.set('Content-Range', o.ContentRange);
  return new Response(o.Body!.transformToWebStream(), { status: o.ContentRange ? 206 : 200, headers: h });
});

// its own handler: Next would otherwise run GET and leave the S3 download open
export const HEAD = (req: Request, ctx: Ctx) => serve(req, ctx, async (key) => {
  const o = await headObject(key);
  return o && new Response(null, { headers: headers(key, o) });
});
