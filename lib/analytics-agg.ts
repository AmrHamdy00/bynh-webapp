/**
 * The one definition of how raw analytics events become daily rows (columns and kinds documented on
 * schema.analyticsDaily). Used twice, so they can never disagree:
 *  - the rollup job stores it for finished days (lib/analytics-rollup.ts)
 *  - the reports compute it live for the days not rolled up yet, usually just today (lib/analytics.ts)
 * Days are Riyadh calendar days.
 */
import { sql, type SQL } from 'drizzle-orm';

export const TZ = 'Asia/Riyadh';
export const COLS = sql.raw('day, kind, key, views, visitors, sessions, n1, n2, n3, label, last_at');

/** Daily rows for the Riyadh days fromDay..toDay (SQL date expressions, inclusive). */
export function aggregate(fromDay: SQL, toDay: SQL): SQL {
  return sql`
  with ev as (
    select (at at time zone 'Asia/Riyadh')::date as day, at, type, path, title, referrer_host, utm_source, utm_campaign,
           visitor, session, device, browser, os, country, label, value
    from events
    where at >= ((${fromDay})::timestamp at time zone 'Asia/Riyadh') and at < (((${toDay}) + 1)::timestamp at time zone 'Asia/Riyadh')
  ),
  pv as (select * from ev where type = 'pageview'),
  ps as (select day, session, count(*) n from pv where session is not null group by day, session),
  eng as (select day, path, session, sum(value) t from ev where type = 'engage' group by day, path, session),
  rd as (select day, path, session, max(value) d from ev where type = 'read' group by day, path, session),
  ck as (select * from ev where type = 'click')
  select t.day, 'total'::text kind, ''::text key, t.views, t.visitors, coalesce(s.sessions, 0)::int sessions,
         coalesce(s.bounced, 0)::bigint n1, coalesce(e.secs, 0)::bigint n2, coalesce(e.n, 0)::bigint n3, null::text label, null::timestamptz last_at
    from (select day, count(*)::int views, count(distinct visitor)::int visitors from pv group by day) t
    left join (select day, count(*)::int sessions, count(*) filter (where n = 1) bounced from ps group by day) s using (day)
    left join (select day, sum(st) secs, count(*) n from (select day, session, sum(t) st from eng group by day, session) x group by day) e using (day)
  union all
  select day, 'path', path, count(*)::int, count(distinct visitor)::int, 0, 0, 0, 0, max(title), null from pv group by day, path
  union all
  select day, 'source', coalesce(utm_source, referrer_host, 'مباشر'), count(*)::int, count(distinct visitor)::int, 0, 0, 0, 0, null, null from pv group by 1, 3
  union all
  select day, 'campaign', utm_campaign, count(*)::int, count(distinct visitor)::int, 0, 0, 0, 0, null, null from pv where utm_campaign is not null group by 1, 3
  union all
  select day, 'device', coalesce(device, ''), count(*)::int, count(distinct visitor)::int, 0, 0, 0, 0, null, null from pv group by 1, 3
  union all
  select day, 'browser', coalesce(browser, ''), count(*)::int, count(distinct visitor)::int, 0, 0, 0, 0, null, null from pv group by 1, 3
  union all
  select day, 'os', coalesce(os, ''), count(*)::int, count(distinct visitor)::int, 0, 0, 0, 0, null, null from pv group by 1, 3
  union all
  select day, 'country', coalesce(country, '—'), count(*)::int, count(distinct visitor)::int, 0, 0, 0, 0, null, null from pv group by 1, 3
  union all
  select day, 'read', path, 0, 0, count(*)::int, sum(d)::bigint, 0, (count(*) filter (where d >= 90))::bigint, null, null from rd group by day, path
  union all
  select day, 'engage', path, 0, 0, count(*)::int, 0, sum(t)::bigint, 0, null, null from eng group by day, path
  union all
  select day, 'click_kind', coalesce(split_part(label, '|', 1), ''), count(*)::int, count(distinct visitor)::int, 0, 0, 0, 0, null, null from ck group by 1, 3
  union all
  select day, 'click_label', coalesce(split_part(label, '|', 1), '') || '|' || coalesce(split_part(label, '|', 2), ''), count(*)::int, 0, 0, 0, 0, 0, null, null from ck group by 1, 3
  union all
  select day, 'click_page', path, count(*)::int, 0, 0, (count(*) filter (where label like 'app_download|%'))::bigint, 0, 0, null, null from ck group by day, path
  union all
  select day, 'notfound', path, count(*)::int, 0, 0, 0, 0, 0, mode() within group (order by referrer_host), max(at) from ev where type = 'notfound' group by day, path`;
}
