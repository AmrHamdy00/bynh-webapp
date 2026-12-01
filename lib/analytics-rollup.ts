/**
 * Analytics maintenance — safe to run any time, as often as you like, from any number of processes:
 *  1. rolls every finished Riyadh day not yet rolled up into analytics_daily (lib/analytics-agg.ts)
 *  2. deletes raw events older than ANALYTICS_RAW_DAYS (default 90) — only days already rolled up
 *
 * Runs: hourly inside the Node server (instrumentation.ts), daily on Vercel (vercel.json cron → /api/cron/analytics/),
 * or by hand: `npm run analytics:rollup`. Reports stay complete in between: days not rolled up are computed live.
 * Raw events are only needed for funnels (sequences inside a session), which therefore cover the last ANALYTICS_RAW_DAYS.
 */
import { sql, type SQL } from 'drizzle-orm';
import { aggregate, COLS } from './analytics-agg';

type Db = { execute: (q: SQL) => Promise<unknown>; transaction: <T>(fn: (tx: { execute: (q: SQL) => Promise<unknown> }) => Promise<T>) => Promise<T> };
const rows = async <T,>(db: { execute: (q: SQL) => Promise<unknown> }, q: SQL) => (await db.execute(q)) as unknown as T[];
const LOCK = 72610401;                         // advisory lock id: one day's rollup at a time (transaction-scoped: pooler-safe)
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

export const rawDays = () => Math.max(7, Number(process.env.ANALYTICS_RAW_DAYS) || 90);

export async function analyticsMaintenance(db: Db, log: (m: string) => void = () => {}) {
  const [{ yesterday }] = await rows<{ yesterday: string }>(db, sql`select to_char((now() at time zone 'Asia/Riyadh')::date - 1, 'YYYY-MM-DD') yesterday`);
  await db.execute(sql`insert into analytics_state (id) values (1) on conflict (id) do nothing`);
  const [st] = await rows<{ rolled: string | null; first: string | null }>(db, sql`
    select to_char(rolled_through, 'YYYY-MM-DD') rolled,
           (select to_char(min((at at time zone 'Asia/Riyadh')::date), 'YYYY-MM-DD') from events) first
    from analytics_state where id = 1`);

  /* 1. rollups */
  let day = st.rolled ? nextDay(st.rolled) : st.first;
  let rolled = 0;
  for (; day && day <= yesterday; day = nextDay(day)) {
    const d = day;
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${LOCK})`);
      const [{ done }] = await rows<{ done: boolean }>(tx, sql`select coalesce(rolled_through >= ${d}::date, false) done from analytics_state where id = 1`);
      if (done) return;                                            // another runner got here first
      await tx.execute(sql`delete from analytics_daily where day = ${d}::date`);
      await tx.execute(sql`insert into analytics_daily (${COLS}) select ${COLS} from (${aggregate(sql`${d}::date`, sql`${d}::date`)}) x`);
      await tx.execute(sql`update analytics_state set rolled_through = ${d}::date, updated_at = now() where id = 1`);
      rolled++;
    });
  }
  if (!st.rolled && !st.first) await db.execute(sql`update analytics_state set rolled_through = ${yesterday}::date, updated_at = now() where id = 1`);

  /* 2. retention: raw events older than ANALYTICS_RAW_DAYS, never a day that isn't rolled up yet */
  const keep = rawDays();
  const [cut] = await rows<{ before: string | null }>(db, sql`
    select least(
      (((now() at time zone 'Asia/Riyadh')::date - ${keep}::int)::timestamp at time zone 'Asia/Riyadh'),
      ((rolled_through + 1)::timestamp at time zone 'Asia/Riyadh'))::text before
    from analytics_state where id = 1 and rolled_through is not null`);
  const before = cut?.before;                                     // none until a first day is rolled up
  let pruned = 0;
  if (before) {
    for (;;) {                                                     // in batches: short transactions, no long table locks
      const r = await rows<{ id: number }>(db, sql`delete from events where id in (select id from events where at < ${before}::timestamptz limit 20000) returning id`);
      pruned += r.length;
      if (r.length < 20000) break;
    }
    await db.execute(sql`update analytics_state set pruned_before = ${before}::timestamptz, updated_at = now() where id = 1`);
  }
  log(`analytics: ${rolled} day(s) rolled up (through ${yesterday}), ${pruned} raw event(s) older than ${keep} days removed`);
  return { rolled, pruned, through: yesterday };
}
