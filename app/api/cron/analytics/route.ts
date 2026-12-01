/**
 * /api/cron/analytics/ — analytics maintenance (lib/analytics-rollup.ts) for hosts without a long-running server
 * (Vercel cron, vercel.json). Needs `Authorization: Bearer <CRON_SECRET>`; Vercel sends it when CRON_SECRET is set.
 */
import { timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { analyticsMaintenance } from '@/lib/analytics-rollup';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET || '';
  const got = Buffer.from(req.headers.get('authorization') || '');
  const want = Buffer.from(`Bearer ${secret}`);
  if (secret.length < 16 || got.length !== want.length || !timingSafeEqual(got, want)) return new Response('Not found', { status: 404 });
  const r = await analyticsMaintenance(db, (m) => console.log(m));
  return Response.json(r);
}
