import 'server-only';
import { request as httpsRequest } from 'node:https';
import { lookup as dnsLookup } from 'node:dns';
import { isIP } from 'node:net';
import { randomUUID } from 'node:crypto';
import sharp, { type Metadata as SharpMeta } from 'sharp';
import { and, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { storeUpload } from '@/lib/media';
import { STAGING, deleteObjects, getBuffer, putObject } from '@/lib/s3';
import { cleanText } from '@/lib/sanitize';

/**
 * Images an agent sends for the articles it proposes. They are checked (real image, size, pixels) and kept in
 * the media bucket under mcp-staging/ (listed in mcp_uploads), unpublished: nobody but a signed-in editor can see them (/admin/ai-image/<id>/, for the review). When the
 * suggestion that uses them is approved, they go through the dashboard's own upload pipeline (re-encoded, which drops
 * anything hidden in the file; WordPress sizes; WebP) into the media library, and the article points at the library copy.
 *
 * In a suggestion an image is written as  mcp-image:<id>  (what upload_image returns). It is stored as the review
 * address /admin/ai-image/<id>/ so the editor's preview shows it; approving swaps that for the library address.
 */
export const MAX_IMAGE = 8 * 1024 * 1024;
const PER_DAY = 60;                          // uploads per key per 24 h
const KEEP_DAYS = 7;                         // unused uploads are deleted after this
export const REVIEW = (id: number) => `/admin/ai-image/${id}/`;
export const REF_RE = /mcp-image:(\d+)/g;
export const REVIEW_RE = /\/admin\/ai-image\/(\d+)\//g;

export class ImageError extends Error {}

/** Private, loopback, link-local and other non-public addresses: never fetched (protects the server's own network). */
function publicIp(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224);
  }
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return publicIp(x.slice(7));
  return !(x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith('ff') || x.startsWith('64:ff9b') || x.startsWith('2001:db8'));
}

/** GET an https image, refusing non-public addresses (checked on the address actually connected to, so DNS tricks don't help). */
function fetchImage(url: string, hops = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let u: URL;
    try { u = new URL(url); } catch { return reject(new ImageError('Invalid image URL.')); }
    if (u.protocol !== 'https:') return reject(new ImageError('Only https:// image URLs are accepted.'));
    if (u.username || u.password) return reject(new ImageError('URLs with credentials are not accepted.'));
    const req = httpsRequest(u, {
      method: 'GET', timeout: 15_000, headers: { 'User-Agent': 'bynh-image-fetch/1.0', Accept: 'image/*' },
      lookup: (host, opts, cb) => dnsLookup(host, { ...opts, all: false }, (err, address, family) => {
        if (err) return cb(err, address, family);
        if (!publicIp(String(address))) return cb(new ImageError('That address is not on the public internet.') as NodeJS.ErrnoException, address, family);
        cb(null, address, family);
      }),
    }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (hops >= 3) return reject(new ImageError('Too many redirects.'));
        return fetchImage(new URL(res.headers.location, u).href, hops + 1).then(resolve, reject);
      }
      if (code !== 200) { res.resume(); return reject(new ImageError(`The image URL answered HTTP ${code}.`)); }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => { size += c.length; if (size > MAX_IMAGE) { req.destroy(); reject(new ImageError('Image larger than 8 MB.')); } else chunks.push(c); });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new ImageError('The image URL took too long to answer.')));
    req.on('error', (e) => reject(e instanceof ImageError ? e : new ImageError(`Could not download the image (${(e as Error).message}).`)));
    req.end();
  });
}

const baseName = (name: string) => cleanText(name, 80).replace(/[\\/]/g, '-') || 'image';

/** Checks and keeps one image. Returns its reference for use in a suggestion. */
export async function stageImage(tokenId: number, input: { base64?: string; url?: string; filename?: string; alt?: string }) {
  await cleanup().catch(() => {});
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.mcpUploads)
    .where(and(eq(s.mcpUploads.tokenId, tokenId), gte(s.mcpUploads.createdAt, new Date(Date.now() - 86400_000))));
  if (n >= PER_DAY) throw new ImageError(`Limit reached: ${PER_DAY} images a day per key.`);
  let buf: Buffer;
  if (input.base64) {
    const b64 = input.base64.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
    if (b64.length > Math.ceil(MAX_IMAGE * 4 / 3) + 4) throw new ImageError('Image larger than 8 MB.');
    buf = Buffer.from(b64, 'base64');
  } else if (input.url) buf = await fetchImage(input.url);
  else throw new ImageError('Give image_base64 or image_url.');
  if (!buf.length || buf.length > MAX_IMAGE) throw new ImageError('Empty image, or larger than 8 MB.');
  let meta: SharpMeta;
  try { meta = await sharp(buf, { limitInputPixels: 40_000_000 }).metadata(); } catch { throw new ImageError('Not an image this site accepts (JPG, PNG, WebP or GIF).'); }
  const fmt = meta.format === 'jpeg' || meta.format === 'png' || meta.format === 'webp' || meta.format === 'gif' ? meta.format : null;
  if (!fmt) throw new ImageError('Not an image this site accepts (JPG, PNG, WebP or GIF).');
  const ext = fmt === 'jpeg' ? 'jpg' : fmt;
  const fromUrl = input.url ? decodeURIComponent(new URL(input.url).pathname.split('/').pop() || '') : '';
  const filename = baseName((input.filename || fromUrl || 'image').replace(/\.[^.]+$/, '')) + '.' + ext;
  const storageKey = STAGING + randomUUID();
  await putObject(storageKey, buf, `image/${fmt}`);
  const [row] = await db.insert(s.mcpUploads).values({
    tokenId, filename, alt: cleanText(input.alt, 300), mime: `image/${fmt}`, width: meta.width ?? null, height: meta.height ?? null, bytes: buf.length, storageKey,
  }).returning({ id: s.mcpUploads.id });
  return { ref: `mcp-image:${row.id}`, id: row.id, width: meta.width, height: meta.height, bytes: buf.length };
}

/** Images written inline as data: URLs in a proposed article become staged uploads too (keeps suggestions small). */
export async function stageInlineImages(tokenId: number, html: string) {
  const found = [...html.matchAll(/src\s*=\s*["'](data:image\/[a-z+]+;base64,[^"']+)["']/gi)];
  for (const m of found) {
    const r = await stageImage(tokenId, { base64: m[1] });
    html = html.split(m[1]).join(r.ref);
  }
  return html;
}

/** mcp-image:<id> → the review address, after checking each id exists and was sent with this key. */
export async function toReview(tokenId: number, html: string) {
  const ids = [...new Set([...html.matchAll(REF_RE)].map((m) => Number(m[1])))];
  if (ids.length) {
    const rows = await db.select({ id: s.mcpUploads.id, tokenId: s.mcpUploads.tokenId }).from(s.mcpUploads).where(inArray(s.mcpUploads.id, ids));
    const mine = new Set(rows.filter((r) => r.tokenId === tokenId).map((r) => r.id));
    const missing = ids.filter((i) => !mine.has(i));
    if (missing.length) throw new ImageError(`Unknown image reference(s): ${missing.map((i) => `mcp-image:${i}`).join(', ')}. Upload with upload_image first.`);
  }
  return html.replace(REF_RE, (_, id) => REVIEW(Number(id)));
}

/** On approval: each staged image used in the html goes into the media library; the html then points at the library copy. */
export async function publishImages(html: string, userId: number) {
  const ids = [...new Set([...html.matchAll(REVIEW_RE)].map((m) => Number(m[1])))];
  const map = new Map<number, { path: string; width: number | null; height: number | null }>();
  for (const id of ids) map.set(id, await publishOne(id, userId));
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const m = tag.match(/\/admin\/ai-image\/(\d+)\//);
    if (!m) return tag;
    const media = map.get(Number(m[1]))!;
    let t = tag.replace(REVIEW_RE, media.path);
    if (media.width && !/\swidth=/.test(t)) t = t.replace(/<img\b/i, `<img width="${media.width}" height="${media.height}"`);
    return t;
  });
}

/** The bytes of a staged image: in the bucket, or still in the database for rows from before S3. */
export const stagedBytes = async (u: { storageKey: string | null; data: Buffer | null }) => (u.storageKey ? getBuffer(u.storageKey) : u.data);

/** One staged image → media library row (once; a second approval reuses it). */
export async function publishOne(id: number, userId: number) {
  const [u] = await db.select().from(s.mcpUploads).where(eq(s.mcpUploads.id, id)).limit(1);
  if (!u) throw new ImageError(`صورة مرفوعة غير موجودة (${id}).`);
  if (u.mediaId) {
    const [m] = await db.select().from(s.media).where(eq(s.media.id, u.mediaId)).limit(1);
    if (m) return { id: m.id, path: m.path, width: m.width, height: m.height };
  }
  const data = await stagedBytes(u);
  if (!data) throw new ImageError(`صورة مرفوعة غير موجودة (${id}).`);
  const m = await storeUpload(new File([new Uint8Array(data)], u.filename, { type: u.mime }), u.alt, userId);
  await db.update(s.mcpUploads).set({ mediaId: m.id }).where(eq(s.mcpUploads.id, id));
  return { id: m.id, path: m.path, width: m.width ?? null, height: m.height ?? null };
}

/** Unused uploads older than a week, and the bytes of ones already in the library, are removed. */
async function cleanup() {
  const old = new Date(Date.now() - KEEP_DAYS * 86400_000);
  const key = { key: s.mcpUploads.storageKey };
  const unused = await db.delete(s.mcpUploads).where(and(isNull(s.mcpUploads.mediaId), lt(s.mcpUploads.createdAt, old))).returning(key);
  const used = await db.delete(s.mcpUploads).where(and(sql`${s.mcpUploads.mediaId} is not null`, lt(s.mcpUploads.createdAt, new Date(Date.now() - 30 * 86400_000)))).returning(key);
  const keys = [...unused, ...used].flatMap((r) => r.key ?? []);
  if (keys.length) await deleteObjects(keys).catch((e) => console.error('staged image delete failed', keys, e));
}
