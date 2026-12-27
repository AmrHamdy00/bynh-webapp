/**
 * WebP copies of uploaded JPEG/PNG files, stored beside them in the bucket as `<file>.jpg.webp`. The uploads route serves
 * the copy at the original address to browsers that accept WebP (Vary: Accept), so pages and image search keep the same
 * URLs while visitors download ~70% fewer bytes. No copy is kept when it isn't smaller.
 */
import sharp from 'sharp';

export const WEBP_SOURCE = /\.(jpe?g|png)$/i;

/** The WebP version of an image, or null when it wouldn't save enough to be worth it. */
export async function webpCopy(src: Buffer): Promise<Buffer | null> {
  const out = await sharp(src, { limitInputPixels: 40_000_000 }).rotate().webp({ quality: 78, effort: 4 }).toBuffer();
  return out.length >= src.length * 0.92 ? null : out;
}
