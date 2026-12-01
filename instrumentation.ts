/**
 * Runs once when the Node server starts (next start / Docker). Schedules the analytics maintenance (daily rollups +
 * raw-event retention, lib/analytics-rollup.ts) every hour. Not on Vercel, where serverless instances come and go —
 * there a daily cron calls /api/cron/analytics/ (vercel.json).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.VERCEL || process.env.ANALYTICS_SCHEDULER === 'off') return;
  const { db } = await import('./lib/db');
  const { analyticsMaintenance } = await import('./lib/analytics-rollup');
  const run = () => analyticsMaintenance(db, (m) => console.log(m)).catch((e) => console.error('analytics maintenance failed:', e?.message || e));
  setTimeout(run, 60_000).unref();                       // a minute after start, then hourly
  setInterval(run, 3_600_000).unref();
}
