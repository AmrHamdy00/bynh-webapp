/**
 * Moves media kept anywhere else into the S3 bucket (lib/s3.ts). Safe to run again: what is already there is skipped, and
 * nothing is deleted from the old places.
 *   npm run media:s3                 # ./storage/uploads, if it exists
 *   npm run media:s3 -- <folder>     # another uploads folder (the one holding 2024/, 2025/…)
 * It also moves files uploaded to Vercel Blob (the test copy; their addresses in the library and in articles are updated)
 * and AI-agent images whose bytes are still in the database.
 * To copy straight from WordPress instead: npm run import:wp -- --only-new
 */
import './env';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, isNotNull, like, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import * as s from '../lib/db/schema';
import { dbUrl, isPooled } from '../lib/db/url';
import { STAGING, UPLOADS, listKeys, mediaType, putMedia, putObject } from '../lib/s3';
import { WEBP_SOURCE } from '../lib/webp';

const arg = process.argv[2];
const ROOT = resolve(arg || 'storage/uploads');
const client = postgres(dbUrl(true), { max: 2, prepare: !isPooled(dbUrl(true)) });
const db = drizzle(client, { schema: s });
let failed = 0;
const fail = (what: string, e: unknown) => { failed++; console.log(`  failed: ${what} (${(e as Error).message})`); };

async function* walk(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else if (e.isFile()) yield p;
  }
}

async function folder(have: Set<string>) {
  const files: string[] = [];
  try { for await (const f of walk(ROOT)) files.push(f); } catch (e) {
    if (!arg && (e as NodeJS.ErrnoException).code === 'ENOENT') return console.log(`folder: none at ${ROOT}`);
    throw e;
  }
  const local = new Set(files);
  let copied = 0, present = 0, refused = 0;
  const queue = [...files];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let f; (f = queue.shift());) {
      // old WebP copies beside an image are made again with it
      if (f.endsWith('.webp') && WEBP_SOURCE.test(f.slice(0, -5)) && local.has(f.slice(0, -5))) continue;
      const key = UPLOADS + relative(ROOT, f).split(sep).join('/'), type = mediaType(f);
      if (!type) { refused++; console.log(`  not copied (file type): ${key}`); continue; }
      if (have.has(key)) { present++; continue; }
      try { await putMedia(key, await readFile(f), type); have.add(key); if (++copied % 250 === 0) console.log(`  ${copied} copied`); } catch (e) { fail(key, e); }
    }
  }));
  console.log(`folder: ${copied} copied, ${present} already there, ${refused} refused`);
}

/** Library rows whose address is a Vercel Blob URL: file → bucket, address → /wp-content/uploads/… everywhere it is used. */
async function vercelBlob(have: Set<string>) {
  const rows = await db.select().from(s.media).where(like(s.media.path, 'https://%.blob.vercel-storage.com/%'));
  let moved = 0;
  for (const m of rows) {
    try {
      const rename = new Map<string, string>();
      for (const url of [m.path, ...Object.values(m.sizes).map((x) => x.path)]) {
        const key = decodeURIComponent(new URL(url).pathname.slice(1)), type = mediaType(key);
        if (!key.startsWith(UPLOADS) || !type) throw new Error(`unexpected address ${url}`);
        if (!have.has(key)) {
          const r = await fetch(url);
          if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
          await putMedia(key, Buffer.from(await r.arrayBuffer()), type);
          have.add(key);
        }
        rename.set(url, `/${key}`);
      }
      await db.transaction(async (tx) => {
        await tx.update(s.media).set({ path: rename.get(m.path)!, sizes: Object.fromEntries(Object.entries(m.sizes).map(([k, v]) => [k, { ...v, path: rename.get(v.path)! }])) }).where(eq(s.media.id, m.id));
        for (const [from, to] of rename) {
          await tx.update(s.posts).set({ content: sql`replace(${s.posts.content}, ${from}, ${to})` }).where(sql`strpos(${s.posts.content}, ${from}) > 0`);
          await tx.update(s.posts).set({ seo: sql`replace(${s.posts.seo}::text, ${from}, ${to})::jsonb` }).where(sql`strpos(${s.posts.seo}::text, ${from}) > 0`);
        }
      });
      moved++;
    } catch (e) { fail(m.path, e); }
  }
  console.log(`vercel blob: ${moved} of ${rows.length} moved`);
}

async function staged() {
  const ids = await db.select({ id: s.mcpUploads.id }).from(s.mcpUploads).where(isNotNull(s.mcpUploads.data));
  let moved = 0;
  for (const { id } of ids) {
    try {
      const [u] = await db.select().from(s.mcpUploads).where(eq(s.mcpUploads.id, id));
      if (!u?.data) continue;
      const storageKey = u.storageKey || STAGING + randomUUID();
      await putObject(storageKey, u.data, u.mime);
      await db.update(s.mcpUploads).set({ storageKey, data: null }).where(eq(s.mcpUploads.id, id));
      moved++;
    } catch (e) { fail(`AI image ${id}`, e); }
  }
  console.log(`AI-agent images in the database: ${moved} of ${ids.length} moved`);
}

async function main() {
  const have = await listKeys(UPLOADS);
  await folder(have);
  await vercelBlob(have);
  await staged();
  await client.end();
  if (failed) { console.log(`${failed} failed: run again to retry`); process.exitCode = 1; }
}
main().catch(async (e) => { console.error(e); await client.end(); process.exit(1); });
