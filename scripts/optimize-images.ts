/**
 * Makes the WebP copies (lib/webp.ts) missing for JPEG/PNG files in the media bucket. The importer, `media:s3` and admin
 * uploads already make them; this is for files put in the bucket another way (e.g. `aws s3 sync`).
 *   npm run media:webp
 */
import './env';
import { availableParallelism } from 'node:os';
import { UPLOADS, getBuffer, listKeys, putObject } from '../lib/s3';
import { webpCopy, WEBP_SOURCE } from '../lib/webp';

async function main() {
  const keys = await listKeys(UPLOADS);
  const queue = [...keys].filter((k) => WEBP_SOURCE.test(k) && !keys.has(`${k}.webp`));
  const total = queue.length;
  let done = 0, made = 0, saved = 0, failed = 0;
  await Promise.all(Array.from({ length: Math.max(2, availableParallelism() - 1) }, async () => {
    for (let k; (k = queue.shift());) {
      try {
        const src = await getBuffer(k);
        const out = src && await webpCopy(src);
        if (src && out) { await putObject(`${k}.webp`, out, 'image/webp'); made++; saved += src.length - out.length; }
      } catch (e) { failed++; console.log(`  failed: ${k} (${(e as Error).message})`); }
      if (++done % 500 === 0) console.log(`  ${done}/${total}`);
    }
  }));
  console.log(`webp: ${total} images without a copy, ${made} copies made, ${(saved / 1048576).toFixed(1)} MB saved, ${failed} failed`);
  if (failed) process.exitCode = 1;
}
main().catch((e) => { console.error(e); process.exit(1); });
