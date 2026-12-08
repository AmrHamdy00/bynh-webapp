/**
 * One-time (re-runnable) import from WordPress into PostgreSQL, through the public REST API.
 *
 *   npx tsx scripts/import-wp.ts                 # posts, tags, categories, media records + download files
 *   npx tsx scripts/import-wp.ts --no-download   # records only
 *   npx tsx scripts/import-wp.ts --no-download --only-new   # add new WordPress posts, change nothing existing
 *   npx tsx scripts/import-wp.ts --no-download --sync       # keep up with WordPress while it is still being edited:
 *       new posts are added; posts edited on WordPress since are updated, unless someone edited them in the dashboard
 *       (those are left as they are and listed); a changed WordPress slug leaves a 301 from the old address; posts that
 *       the live site 301-redirects (merged: noindex or gone on WordPress) get the same redirect here and are unpublished.
 *       Tags, categories, media records and page SEO: only new ones are added, existing rows are never changed.
 *
 * Keeps everything search engines see: same slugs, same WordPress ids, published/modified dates, the full Yoast
 * SEO data (title, description, canonical, robots, Open Graph, Twitter, JSON-LD graph), and every uploaded file
 * at its identical path (/wp-content/uploads/YYYY/MM/name.ext) under UPLOAD_DIR.
 * Env: DATABASE_URL, WP_API_URL (default https://bynh.sa/wp-json/wp/v2), UPLOAD_DIR (default ./storage/uploads).
 * In the cloud container run with NODE_USE_ENV_PROXY=1.
 */
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql, eq, and, gte, lte, isNotNull } from 'drizzle-orm';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { ensureWebp } from '../lib/webp';
import { dirname, join, resolve } from 'node:path';
import * as s from '../lib/db/schema';
import { dbUrl, isPooled } from '../lib/db/url';
import { rewriteHtml, yoastToSeo, decodeEntities, stripTags } from '../lib/content';

const API = (process.env.WP_API_URL || 'https://bynh.sa/wp-json/wp/v2').replace(/\/$/, '');
const ORIGIN = new URL(API).origin;
const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || join(process.cwd(), 'storage/uploads'));
const DOWNLOAD = !process.argv.includes('--no-download');
// --only-new: add what WordPress has and the database doesn't (new posts, their media/tags); never change existing rows
const ONLY_NEW = process.argv.includes('--only-new');
const SYNC = process.argv.includes('--sync');
const ADD_ONLY = ONLY_NEW || SYNC;   // taxonomy, media records, page SEO
// direct (unpooled) connection when available, e.g. Neon on Vercel
const client = postgres(dbUrl(true), { max: 4, prepare: !isPooled(dbUrl(true)) });
const db = drizzle(client, { schema: s });

async function api(path: string) {
  for (let i = 0; ; i++) {
    const r = await fetch(`${API}${path}`, { headers: { Accept: 'application/json' } });
    if (r.ok) return { data: (await r.json()) as any[], pages: +(r.headers.get('x-wp-totalpages') || 1) };
    if (i >= 3) throw new Error(`${r.status} ${path}`);
    await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
  }
}
async function all(path: string) {
  const sep = path.includes('?') ? '&' : '?';
  const first = await api(`${path}${sep}per_page=100&page=1`);
  const out = [...first.data];
  for (let p = 2; p <= first.pages; p++) out.push(...(await api(`${path}${sep}per_page=100&page=${p}`)).data);
  return out;
}
const dslug = (x: string) => { try { return decodeURIComponent(x); } catch { return x; } };
const uploadPath = (url: string) => { const m = /\/wp-content\/uploads\/[^?#"' ]+/.exec(url); return m ? dslug(m[0]) : null; };

/* --sync */
const synced = { added: 0, updated: 0, kept: [] as string[], merged: 0 };
type PostRow = typeof s.posts.$inferInsert & { id: number; slug: string; modifiedAt: Date };

/** A post WordPress has and we have: take WordPress's newer version, unless it was edited in the dashboard. */
async function updateFromWordPress(row: PostRow) {
  const [cur] = await db.select({ slug: s.posts.slug, status: s.posts.status, modifiedAt: s.posts.modifiedAt }).from(s.posts).where(eq(s.posts.id, row.id));
  if (!cur || +row.modifiedAt <= +cur.modifiedAt + 1000) return false;          // not newer on WordPress
  // a dashboard edit stamps the post's modified time and saves a revision in the same moment
  const [edited] = await db.select({ at: s.postRevisions.at }).from(s.postRevisions).where(and(eq(s.postRevisions.postId, row.id),
    gte(s.postRevisions.at, new Date(+cur.modifiedAt - 10_000)), lte(s.postRevisions.at, new Date(+cur.modifiedAt + 10_000)))).limit(1);
  if (edited) { synced.kept.push(cur.slug); return false; }
  const { id: _id, createdAt: _c, ...set } = row;
  try {
    await db.update(s.posts).set({ ...set, status: cur.status }).where(eq(s.posts.id, row.id));   // an unpublished post stays unpublished
  } catch (e) { console.log(`sync: could not update ${cur.slug} (${(e as Error).message})`); return false; }   // e.g. its new slug is taken
  if (cur.slug !== row.slug)
    await db.insert(s.redirects).values({ fromPath: `/${cur.slug}/`, toPath: `/${row.slug}/`, code: 301, note: 'slug changed on WordPress (sync)' }).onConflictDoNothing();
  console.log(`updated from WordPress: ${row.slug}`); synced.updated++;
  return true;
}

/** Posts the live site no longer shows at their address: WordPress keeps some merged posts published but noindex and
 *  301s their URL to the post that replaced them (a redirect plugin, invisible to the REST API), or drops them. For our
 *  published posts that WordPress lists as noindex or no longer lists, ask the live site; a 301/308 to another page there
 *  becomes the same redirect here, and the post is unpublished (draft, nothing deleted). */
async function syncRedirected(wpIds: Set<number>) {
  const ours = await db.select({ id: s.posts.id, slug: s.posts.slug, wpId: s.posts.wpId, seo: s.posts.seo }).from(s.posts)
    .where(and(eq(s.posts.status, 'published'), isNotNull(s.posts.wpId)));
  const missing = ours.filter((o) => !wpIds.has(o.wpId!));
  if (missing.length > Math.max(20, ours.length * 0.1)) { console.log(`sync: ${missing.length} posts missing from WordPress's list — looks like an incomplete answer, nothing unpublished`); return; }
  const check = ours.filter((o) => !wpIds.has(o.wpId!) || /noindex/i.test(String((o.seo as Record<string, unknown>)?.robots ?? '')));
  const queue = [...check];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let o; (o = queue.shift());) {
      const r = await fetch(`${ORIGIN}/${encodeURIComponent(o.slug)}/`, { redirect: 'manual' }).catch(() => null);
      const loc = r?.headers.get('location');
      const to = loc ? new URL(loc, ORIGIN) : null;
      const toPath = to ? dslug(to.pathname) : '';
      if (!r || ![301, 308].includes(r.status) || !to || to.origin !== ORIGIN || toPath === `/${o.slug}/`) {
        if (!wpIds.has(o.wpId!)) console.log(`sync: gone from WordPress (live answers HTTP ${r?.status ?? '—'}), left as it is: ${o.slug}`);
        continue;
      }
      await db.insert(s.redirects).values({ fromPath: `/${o.slug}/`, toPath, code: 301, note: 'redirected on live WordPress (sync)' }).onConflictDoNothing();
      await db.update(s.posts).set({ status: 'draft' }).where(eq(s.posts.id, o.id));
      console.log(`redirected on WordPress: ${o.slug} → ${toPath} (same redirect added, post unpublished)`); synced.merged++;
    }
  }));
}

async function main() {
  console.log(`importing from ${API}`);

  /* taxonomy */
  const tags = await all('/tags?_fields=id,slug,name,description');
  for (const t of tags) {
    const v = { id: t.id, slug: dslug(t.slug), name: decodeEntities(t.name), description: t.description || '' };
    if (ADD_ONLY) await db.insert(s.tags).values(v).onConflictDoNothing();
    else await db.insert(s.tags).values(v).onConflictDoUpdate({ target: s.tags.id, set: { slug: v.slug, name: v.name, description: v.description } });
  }
  const cats = await all('/categories?_fields=id,slug,name,description');
  for (const c of cats) {
    const v = { id: c.id, slug: dslug(c.slug), name: decodeEntities(c.name), description: c.description || '' };
    if (ADD_ONLY) await db.insert(s.categories).values(v).onConflictDoNothing();
    else await db.insert(s.categories).values(v).onConflictDoUpdate({ target: s.categories.id, set: { slug: v.slug, name: v.name, description: v.description } });
  }
  console.log(`tags ${tags.length}, categories ${cats.length}`);

  /* media library */
  const mediaRaw = await all('/media?_fields=id,date_gmt,source_url,mime_type,media_details,alt_text,title');
  const files = new Set<string>();
  for (const m of mediaRaw) {
    const path = uploadPath(m.source_url);
    if (!path) continue;
    files.add(path);
    const sizes: Record<string, s.MediaSize> = {};
    for (const [k, v] of Object.entries<any>(m.media_details?.sizes || {})) {
      const p = uploadPath(v.source_url); if (!p) continue;
      sizes[k] = { path: p, width: v.width, height: v.height }; files.add(p);
    }
    const row = { id: m.id, wpId: m.id, path, mime: m.mime_type, width: m.media_details?.width ?? null, height: m.media_details?.height ?? null,
      bytes: m.media_details?.filesize ?? null, alt: m.alt_text || '', title: decodeEntities(m.title?.rendered || ''), sizes,
      createdAt: new Date(m.date_gmt + 'Z') };
    if (ADD_ONLY) await db.insert(s.media).values(row).onConflictDoNothing();
    else await db.insert(s.media).values(row).onConflictDoUpdate({ target: s.media.id, set: row });
  }
  console.log(`media records ${mediaRaw.length}`);

  /* posts */
  const fields = 'id,slug,status,date_gmt,modified_gmt,title,excerpt,content,featured_media,tags,categories,yoast_head_json';
  const posts = await all(`/posts?_fields=${fields}`);
  const mediaIds = new Set(mediaRaw.map((m) => m.id));
  for (const p of posts) {
    const content = rewriteHtml(p.content?.rendered || '');
    for (const m of content.matchAll(/\/wp-content\/uploads\/[^"'\s,)]+/g)) files.add(dslug(m[0]));
    const y = p.yoast_head_json || {};
    const row = {
      id: p.id, wpId: p.id, slug: dslug(p.slug), status: 'published' as const,
      title: decodeEntities(stripTags(p.title?.rendered || '')),
      excerpt: decodeEntities(stripTags(p.excerpt?.rendered || '')).replace(/\s*\[…\]$|\s*\[&hellip;\]$/, '').trim(),
      content, coverMediaId: mediaIds.has(p.featured_media) ? p.featured_media : null,
      authorName: y.author || 'فريق بينه',
      seo: yoastToSeo(y), schema: y.schema ?? null,
      readingMinutes: parseInt(y.twitter_misc?.['وقت القراءة المُقدّر'] || '', 10) || null,
      publishedAt: new Date(p.date_gmt + 'Z'), modifiedAt: new Date(p.modified_gmt + 'Z'),
      createdAt: new Date(p.date_gmt + 'Z'),
    };
    if (ADD_ONLY) {
      const added = await db.insert(s.posts).values(row).onConflictDoNothing().returning({ id: s.posts.id });
      if (added.length) { console.log(`new post: ${row.slug}`); synced.added++; }
      else if (!SYNC || !(await updateFromWordPress(row))) continue;   // already there and not to be changed: leave it alone
    } else await db.insert(s.posts).values(row).onConflictDoUpdate({ target: s.posts.id, set: row });
    await db.delete(s.postTags).where(sql`${s.postTags.postId} = ${p.id}`);
    await db.delete(s.postCategories).where(sql`${s.postCategories.postId} = ${p.id}`);
    if (p.tags?.length) await db.insert(s.postTags).values(p.tags.map((t: number) => ({ postId: p.id, tagId: t }))).onConflictDoNothing();
    if (p.categories?.length) await db.insert(s.postCategories).values(p.categories.map((c: number) => ({ postId: p.id, categoryId: c }))).onConflictDoNothing();
  }
  console.log(`posts ${posts.length}`);
  if (SYNC) await syncRedirected(new Set(posts.map((p) => p.id)));
  /* SEO of the WordPress pages that now live as coded Next.js pages (same paths) */
  const pages = await all('/pages?_fields=id,link,title,date_gmt,modified_gmt,yoast_head_json');
  for (const pg of pages) {
    const path = dslug(new URL(pg.link).pathname);
    const y = pg.yoast_head_json || {};
    const row = { path, name: decodeEntities(pg.title?.rendered || path), seo: yoastToSeo(y), ogType: y.og_type || 'article', schema: y.schema ?? null,
      publishedAt: new Date(pg.date_gmt + 'Z'), modifiedAt: new Date(pg.modified_gmt + 'Z'), wpId: pg.id };
    if (ADD_ONLY) await db.insert(s.pageSeo).values(row).onConflictDoNothing();
    else await db.insert(s.pageSeo).values(row).onConflictDoUpdate({ target: s.pageSeo.path, set: row });
  }
  console.log(`pages (SEO) ${pages.length}`);

  /* WordPress pages that were dropped in the new site, and other known legacy URLs */
  const legacy: [string, string, string][] = [
    ['/training/', '/', 'old empty page'], ['/landing/', '/', 'old copy of the home page'], ['/soon/', '/', 'old placeholder'],
    ['/my-account/', '/', 'old WooCommerce page'], ['/checkout/', '/', 'old WooCommerce page'],
    ['/بينه-محامين-مرخصين/', '/', 'old WordPress home page slug'], ['/افضل-محامي-في-الرياض/', '/أفضل-محامي-في-الرياض/', 'old spelling of the post slug (live bynh.sa redirects it there)'],
  ];
  for (const [fromPath, toPath, note] of legacy) await db.insert(s.redirects).values({ fromPath, toPath, code: 301, note }).onConflictDoNothing();
  // correction to an earlier version of this list (only where the row is still as the importer left it)
  await db.update(s.redirects).set({ toPath: '/أفضل-محامي-في-الرياض/', note: 'old spelling of the post slug (live bynh.sa redirects it there)' })
    .where(and(eq(s.redirects.fromPath, '/افضل-محامي-في-الرياض/'), eq(s.redirects.toPath, '/المدونة/'), eq(s.redirects.note, 'deleted post still linked from articles')));
  if (SYNC) {
    console.log(`sync: ${synced.added} new, ${synced.updated} updated, ${synced.merged} redirected like on live, ${synced.kept.length} kept (edited in the dashboard)`);
    for (const k of synced.kept) console.log(`  kept, edited in the dashboard (WordPress has a newer version): ${k}`);
  }

  // rows made on this site get ids from 1,000,000 up (see drizzle/0004): far above WordPress's, so a post, tag or image
  // the sync brings in later can never take the id of one made in the dashboard
  for (const t of ['posts', 'media', 'tags', 'categories'])
    await client.unsafe(`select setval(pg_get_serial_sequence('${t}','id'), greatest((select max(id) from ${t}), 999999))`);

  /* files */
  if (DOWNLOAD) {
    const list = [...files];
    let ok = 0, skipped = 0, failed: string[] = [];
    const queue = [...list];
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let p; (p = queue.shift());) {
        const dest = join(UPLOAD_DIR, p.replace(/^\/wp-content\/uploads\//, ''));
        if (!dest.startsWith(UPLOAD_DIR + '/')) { failed.push(p); continue; }
        // files that can carry script are never copied (nginx and the uploads route refuse to serve them anyway)
        if (/\.(php\d?|phtml|html?|xht|xhtml|shtml|svgz?|js|mjs|xml|swf|exe|sh)$/i.test(p)) { skipped++; continue; }
        try { await stat(dest); skipped++; continue; } catch {}
        try {
          const r = await fetch(ORIGIN + encodeURI(p));
          if (!r.ok) { failed.push(`${r.status} ${p}`); continue; }
          await mkdir(dirname(dest), { recursive: true });
          await writeFile(dest, Buffer.from(await r.arrayBuffer()));
          await ensureWebp(dest).catch(() => {});   // WebP copy for browsers that accept it (lib/webp.ts)
          if (++ok % 250 === 0) console.log(`  files ${ok}/${list.length}`);
        } catch (e) { failed.push(`${String(e)} ${p}`); }
      }
    }));
    console.log(`files: ${ok} downloaded, ${skipped} already present, ${failed.length} failed`);
    if (failed.length) await writeFile(join(process.cwd(), 'storage/import-failed.txt'), failed.join('\n'));
  }
  await client.end();
}

main().catch(async (e) => { console.error(e); await client.end(); process.exit(1); });
