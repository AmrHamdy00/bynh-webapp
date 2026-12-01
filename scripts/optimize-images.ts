/**
 * Makes the WebP copies (lib/webp.ts) for every JPEG/PNG under UPLOAD_DIR. Idempotent: only new or changed files.
 *   npm run media:webp            (after an import; the importer and admin uploads also make them for new files)
 */
import { readdir } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { ensureWebp, WEBP_SOURCE } from '../lib/webp';

const ROOT = resolve(process.env.UPLOAD_DIR || join(process.cwd(), 'storage/uploads'));

async function* walk(dir: string): AsyncGenerator<string> {
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else if (WEBP_SOURCE.test(e.name)) yield p;
  }
}

async function main() {
  const files: string[] = [];
  for await (const f of walk(ROOT)) files.push(f);
  let done = 0, made = 0, saved = 0, failed = 0;
  const queue = [...files];
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
    for (let f; (f = queue.shift());) {
      try { const s = await ensureWebp(f); if (s) { made++; saved += s; } } catch { failed++; }
      if (++done % 500 === 0) console.log(`  ${done}/${files.length}`);
    }
  }));
  console.log(`webp: ${files.length} images, ${made} copies made, ${(saved / 1048576).toFixed(1)} MB saved, ${failed} failed`);
}
main();
