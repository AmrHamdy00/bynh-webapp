import { unstable_cache } from 'next/cache';

/**
 * Docker images are built before any database exists (BUILD_WITHOUT_DB=1, set only in the Dockerfile's build stage).
 * Then the cached data functions return empty results without touching the database or the cache, the build succeeds,
 * and docker/entrypoint.sh drops the pages rendered that way so the running server renders them from real data.
 */
export const NO_DB_BUILD = process.env.BUILD_WITHOUT_DB === '1';

/** unstable_cache, except in a database-less build (see above), where it returns `empty`. */
export function dbCache<A extends unknown[], R>(fn: (...a: A) => Promise<R>, keys: string[], opts: { tags: string[]; revalidate: number }, empty: R) {
  return NO_DB_BUILD ? async (..._a: A): Promise<R> => empty : unstable_cache(fn, keys, opts);
}
