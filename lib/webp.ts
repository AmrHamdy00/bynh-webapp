/**
 * WebP copies of uploaded JPEG/PNG files, stored beside them as `<file>.jpg.webp`. nginx (deploy/nginx.conf) and the
 * uploads route serve the copy at the original address to browsers that accept WebP (Vary: Accept), so pages and
 * image search keep the same URLs while visitors download ~70% fewer bytes. No copy is kept when it isn't smaller.
 */
import sharp from 'sharp';
import { stat, writeFile, unlink } from 'node:fs/promises';

export const WEBP_SOURCE = /\.(jpe?g|png)$/i;

/** Writes `${file}.webp` if missing or older than the file. Returns the bytes saved (0 when skipped). */
export async function ensureWebp(file: string, force = false): Promise<number> {
  if (!WEBP_SOURCE.test(file)) return 0;
  const src = await stat(file);
  if (!force) {
    try { const w = await stat(`${file}.webp`); if (w.mtimeMs >= src.mtimeMs) return 0; } catch {}
  }
  const out = await sharp(file, { limitInputPixels: 40_000_000 }).rotate().webp({ quality: 78, effort: 4 }).toBuffer();
  if (out.length >= src.size * 0.92) { await unlink(`${file}.webp`).catch(() => {}); return 0; }   // not worth it: the original is served
  await writeFile(`${file}.webp`, out);
  return src.size - out.length;
}
