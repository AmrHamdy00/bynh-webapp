/**
 * The media bucket: the only place uploaded files are stored. Used by the app and by the scripts (no server-only here).
 *
 *   wp-content/uploads/YYYY/MM/name.ext        the media library; same path as the public address, which is unchanged
 *   wp-content/uploads/YYYY/MM/name.jpg.webp   WebP copy of a JPEG/PNG (lib/webp.ts)
 *   mcp-staging/<uuid>                         images an AI agent proposed, before approval (never public)
 *
 * S3_PREFIX (e.g. "public") puts the media library in that folder of the bucket: public/wp-content/uploads/… Only here:
 * the rest of the code, the database and the public addresses never include it. mcp-staging/ stays at the top of the
 * bucket, so images not approved yet don't land in a folder the bucket policy opens to everyone.
 *
 * Nothing needs the bucket to be public: visitors get files through /wp-content/uploads/… (app/wp-content/uploads), not from S3 itself.
 * Env: S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY; S3_ENDPOINT + S3_FORCE_PATH_STYLE=1 for other
 * S3-compatible services. Without keys, the AWS SDK's own lookup applies (e.g. the server's IAM role).
 */
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectsCommand, paginateListObjectsV2 } from '@aws-sdk/client-s3';
import { extname } from 'node:path';
import { webpCopy, WEBP_SOURCE } from './webp';

export const UPLOADS = 'wp-content/uploads/';
export const STAGING = 'mcp-staging/';

/** File types that are stored and served; anything else (html, js, php…) is refused. */
const TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon',
};
export const mediaType = (name: string): string | undefined => TYPES[extname(name).toLowerCase()];

let client: S3Client | undefined;
function s3() {
  const Bucket = process.env.S3_BUCKET;
  if (!Bucket) throw new Error('S3_BUCKET is not set: media storage needs the S3_* settings (see .env.example)');
  const { S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey, S3_ENDPOINT, S3_REGION, S3_FORCE_PATH_STYLE } = process.env;
  client ??= new S3Client({
    region: S3_REGION || 'us-east-1',
    ...(S3_ENDPOINT ? { endpoint: S3_ENDPOINT } : {}),
    forcePathStyle: S3_FORCE_PATH_STYLE === '1',
    ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
    // the SDK's newer default checksums are refused by some S3-compatible services
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    requestHandler: { connectionTimeout: 5_000, socketTimeout: 60_000, httpsAgent: { maxSockets: 200 }, httpAgent: { maxSockets: 200 } },
  });
  return { client, Bucket };
}

/** Our key → the key in the bucket. */
const prefix = () => { const p = (process.env.S3_PREFIX || '').trim().replace(/^\/+|\/+$/g, ''); return p && `${p}/`; };
const inBucket = (key: string) => (key.startsWith(UPLOADS) ? prefix() + key : key);

const statusOf = (e: unknown) => (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;

export async function putObject(Key: string, Body: Buffer, ContentType: string) {
  const { client, Bucket } = s3();
  await client.send(new PutObjectCommand({ Bucket, Key: inBucket(Key), Body, ContentType, CacheControl: Key.startsWith(UPLOADS) ? 'public, max-age=31536000, immutable' : 'private, no-store' }));
}

/** Stores a media file, with its WebP copy when that is worth having. */
export async function putMedia(key: string, body: Buffer, type: string) {
  await putObject(key, body, type);
  const webp = WEBP_SOURCE.test(key) ? await webpCopy(body).catch(() => null) : null;   // an unreadable old image is kept without a copy
  if (webp) await putObject(`${key}.webp`, webp, 'image/webp');
}

/** The object, 'unchanged' (matches ifNoneMatch), 'bad-range', or null when it doesn't exist. Other errors are thrown. */
export async function getObject(Key: string, o: { range?: string; ifNoneMatch?: string } = {}) {
  const { client, Bucket } = s3();
  try {
    return await client.send(new GetObjectCommand({ Bucket, Key: inBucket(Key), Range: o.range, IfNoneMatch: o.ifNoneMatch }));
  } catch (e) {
    const st = statusOf(e);
    if (st === 304) return 'unchanged' as const;
    if (st === 416) return 'bad-range' as const;
    if (st === 404 && (e as Error).name === 'NoSuchKey') return null;
    throw e;
  }
}

export async function getBuffer(key: string): Promise<Buffer | null> {
  const r = await getObject(key);
  return r && typeof r === 'object' ? Buffer.from(await r.Body!.transformToByteArray()) : null;
}

export async function headObject(Key: string) {
  const { client, Bucket } = s3();
  try { return await client.send(new HeadObjectCommand({ Bucket, Key: inBucket(Key) })); } catch (e) { if (statusOf(e) === 404) return null; throw e; }
}

export async function deleteObjects(keys: string[]) {
  const { client, Bucket } = s3();
  for (let i = 0; i < keys.length; i += 1000) {
    const r = await client.send(new DeleteObjectsCommand({ Bucket, Delete: { Quiet: true, Objects: keys.slice(i, i + 1000).map((k) => ({ Key: inBucket(k) })) } }));
    if (r.Errors?.length) throw new Error(`S3 delete failed: ${r.Errors.map((x) => `${x.Key} (${x.Code})`).join(', ')}`);
  }
}

/** Every key under a prefix (the scripts use it to skip what is already there). */
export async function listKeys(under: string): Promise<Set<string>> {
  const { client, Bucket } = s3();
  const out = new Set<string>();
  for await (const page of paginateListObjectsV2({ client }, { Bucket, Prefix: inBucket(under) })) for (const o of page.Contents || []) out.add(o.Key!.slice(inBucket(under).length - under.length));
  return out;
}
