import 'server-only';
import { eq } from 'drizzle-orm';
import { db, schema as s } from './db';

/** Published campaign pages, slug → id, in memory for the middleware (refreshed every 60 s and right after admin edits). */
const g = globalThis as unknown as { __bynhLanding?: { at: number; map: Map<string, number> } | null; __bynhLandingLoading?: Promise<Map<string, number>> | null };

export function invalidateLanding() { g.__bynhLanding = null; }

/** The id of the published campaign page at a decoded path ("/summer-offer/"), if any. */
export async function landingAt(path: string): Promise<number | undefined> {
  const slug = /^\/([^/]+)\/?$/.exec(path)?.[1];
  if (!slug || slug.includes('.')) return undefined;
  const c = g.__bynhLanding;
  if (c && Date.now() - c.at < 60_000) return c.map.get(slug);
  g.__bynhLandingLoading ??= db.select({ id: s.landingPages.id, slug: s.landingPages.slug }).from(s.landingPages).where(eq(s.landingPages.status, 'published'))
    .then((rows) => new Map(rows.map((r) => [r.slug, r.id])))
    .finally(() => { g.__bynhLandingLoading = null; });
  const map = await g.__bynhLandingLoading;
  g.__bynhLanding = { at: Date.now(), map };
  return map.get(slug);
}
