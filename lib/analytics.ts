import 'server-only';
/** Reporting queries. Day buckets are Riyadh calendar days; past days come from analytics_daily (lib/analytics-rollup.ts). */
import { sql, type SQL } from 'drizzle-orm';
import { db } from './db';
import { aggregate, COLS, TZ } from './analytics-agg';

export type Range = { from: Date; to: Date; days: number; key: string; d1: string; d2: string };

const riyadhDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const mk = (d1: string, d2: string, key: string): Range => ({
  d1, d2, key, from: new Date(`${d1}T00:00:00+03:00`), to: new Date(`${d2}T23:59:59.999+03:00`),
  days: Math.round((Date.parse(d2) - Date.parse(d1)) / 86400000) + 1,
});

/** ?range=1|7|30|90|365 (today and the days before it, Riyadh calendar days) or ?from=YYYY-MM-DD&to=YYYY-MM-DD */
export function parseRange(sp: { range?: string; from?: string; to?: string }): Range {
  const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  if (ok(sp.from) && ok(sp.to) && sp.from! <= sp.to!) return mk(sp.from!, sp.to!, 'custom');
  const days = [1, 7, 30, 90, 365].includes(Number(sp.range)) ? Number(sp.range) : 30;
  const today = riyadhDay();
  return mk(addDays(today, -(days - 1)), today, String(days));
}
const prev = (r: Range): Range => mk(addDays(r.d1, -r.days), addDays(r.d1, -1), r.key);
const rows = async <T,>(q: SQL) => (await db.execute(q)) as unknown as T[];
/** raw-event window, for the reports that need individual events (funnels) */
const W = (r: Range) => sql`at >= ${r.from.toISOString()}::timestamptz and at <= ${r.to.toISOString()}::timestamptz`;

/**
 * Daily rows for the range: stored rollups for the days already rolled up, plus the same aggregation computed live
 * from raw events for the rest (normally only today). Every report below reads this.
 */
const CUTOFF = sql`coalesce((select rolled_through from analytics_state where id = 1), '1900-01-01'::date)`;
function src(r: Range) {
  return sql`(select ${COLS} from analytics_daily where day >= ${r.d1}::date and day <= least(${r.d2}::date, ${CUTOFF})
    union all
    select ${COLS} from (${aggregate(sql`greatest(${r.d1}::date, ${CUTOFF} + 1)`, sql`${r.d2}::date`)}) live)`;
}

export async function summary(r: Range) {
  const one = async (x: Range) => (await rows<{ visitors: number; sessions: number; pageviews: number; engaged: number; bounce: number }>(sql`
    select coalesce(sum(visitors), 0)::int visitors, coalesce(sum(sessions), 0)::int sessions, coalesce(sum(views), 0)::int pageviews,
           coalesce(round(sum(n2)::numeric / nullif(sum(n3), 0)), 0)::int engaged,
           coalesce(round(100.0 * sum(n1) / nullif(sum(sessions), 0)), 0)::int bounce
    from ${src(x)} s where kind = 'total'`))[0];
  const [now, before] = await Promise.all([one(r), one(prev(r))]);
  return { now, before };
}

export async function daily(r: Range) {
  return rows<{ day: string; visitors: number; pageviews: number }>(sql`
    with t as (select day, sum(visitors) v, sum(views) p from ${src(r)} s where kind = 'total' group by day)
    select to_char(d.dt, 'YYYY-MM-DD') as "day", coalesce(t.v, 0)::int visitors, coalesce(t.p, 0)::int pageviews
    from generate_series(${r.d1}::date, ${r.d2}::date, interval '1 day') d(dt) left join t on t.day = d.dt::date order by d.dt`);
}

export async function breakdown(r: Range, dim: 'path' | 'source' | 'device' | 'browser' | 'os' | 'country' | 'campaign', limit = 15) {
  return rows<{ key: string; visitors: number; views: number }>(sql`
    select nullif(key, '') as key, sum(visitors)::int visitors, sum(views)::int views from ${src(r)} s
    where kind = ${dim} group by key order by views desc limit ${limit}`);
}

/** Per-article reading: views, readers, average depth, completion (≥ 90 %), average engaged time. */
export async function blogReading(r: Range, limit = 50) {
  return rows<{ path: string; title: string | null; views: number; readers: number; depth: number; completion: number; seconds: number }>(sql`
    with s as ${src(r)},
    v as (select key path, sum(views) views, sum(visitors) readers, max(label) title from s where kind = 'path' group by key),
    rd as (select key path, sum(n1)::numeric / nullif(sum(sessions), 0) depth, 100.0 * sum(n3) / nullif(sum(sessions), 0) completion from s where kind = 'read' group by key),
    en as (select key path, sum(n2)::numeric / nullif(sum(sessions), 0) seconds from s where kind = 'engage' group by key)
    select v.path, v.title, v.views::int, v.readers::int, coalesce(round(rd.depth), 0)::int depth, coalesce(round(rd.completion), 0)::int completion, coalesce(round(en.seconds), 0)::int seconds
    from v join rd on rd.path = v.path left join en on en.path = v.path
    order by v.views desc limit ${limit}`);
}

export async function clicks(r: Range) {
  const [byKind, byLabel, byPage] = await Promise.all([
    rows<{ kind: string; clicks: number; visitors: number }>(sql`select key kind, sum(views)::int clicks, sum(visitors)::int visitors from ${src(r)} s where kind = 'click_kind' group by key order by 2 desc`),
    rows<{ kind: string; text: string; clicks: number }>(sql`select split_part(key, '|', 1) kind, split_part(key, '|', 2) text, sum(views)::int clicks from ${src(r)} s where kind = 'click_label' group by key order by 3 desc limit 30`),
    rows<{ path: string; clicks: number; downloads: number }>(sql`select key path, sum(views)::int clicks, sum(n1)::int downloads from ${src(r)} s where kind = 'click_page' group by key order by 2 desc limit 20`),
  ]);
  return { byKind, byLabel, byPage };
}

/** Views and visitors of one page per day (for the AI agents' traffic tool). */
export async function pathDaily(r: Range, path: string) {
  return rows<{ day: string; visitors: number; views: number }>(sql`
    with t as (select day, sum(visitors) v, sum(views) p from ${src(r)} s where kind = 'path' and key = ${path} group by day)
    select to_char(d.dt, 'YYYY-MM-DD') as "day", coalesce(t.v, 0)::int visitors, coalesce(t.p, 0)::int views
    from generate_series(${r.d1}::date, ${r.d2}::date, interval '1 day') d(dt) left join t on t.day = d.dt::date order by d.dt`);
}

export async function notFound(r: Range) {
  return rows<{ path: string; hits: number; referrer: string | null; last: string }>(sql`
    select key path, sum(views)::int hits, (array_agg(label order by views desc))[1] referrer, max(last_at)::text last
    from ${src(r)} s where kind = 'notfound' group by key order by hits desc limit 200`);
}

export type Step = { type: 'pageview' | 'click' | 'form'; match: string; label: string };
/**
 * Funnel: sessions that did step 1, then step 2 later in the same session, and so on.
 * match: pageview → path, * as wildcard ("/المدونة/*"); click → kind or kind|text prefix ("app_download"); form → form name.
 */
export async function funnel(r: Range, steps: Step[]) {
  const cond = (st: Step) => {
    const pat = st.match.replace(/[%_]/g, (c) => '\\' + c).replace(/\*/g, '%');
    if (st.type === 'pageview') return sql`type = 'pageview' and path like ${pat}`;
    if (st.type === 'click') return sql`type = 'click' and (label like ${pat + '|%'} or label like ${pat})`;
    return sql`type = 'form' and label like ${pat}`;
  };
  const out: { label: string; sessions: number }[] = [];
  let prevQ: ReturnType<typeof sql> | null = null;
  for (const [i, st] of steps.entries()) {
    const q: ReturnType<typeof sql> = i === 0
      ? sql`select session, min(at) t from events where ${cond(st)} and ${W(r)} group by session`
      : sql`select e.session, min(e.at) t from events e join (${prevQ}) p on p.session = e.session and e.at > p.t where ${cond(st)} and ${W(r)} group by e.session`;
    const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int n from (${q}) x`);
    out.push({ label: st.label, sessions: n });
    prevQ = q;
  }
  return out;
}
