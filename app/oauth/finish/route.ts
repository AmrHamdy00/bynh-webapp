/** Last step after an admin approved or refused an AI app: drop the pending-request cookie and send the browser back to the app. */
import { clearPendingCookie, finishTarget } from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const to = finishTarget(q.get('to'), q.get('sig'));
  if (!to) return new Response('Invalid link', { status: 400, headers: { 'Cache-Control': 'no-store' } });
  return new Response(null, { status: 302, headers: { Location: to, 'Set-Cookie': clearPendingCookie(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
