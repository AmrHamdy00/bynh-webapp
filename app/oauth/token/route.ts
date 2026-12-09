/** OAuth token endpoint: one-time code (+ PKCE) → MCP key, and refresh (rotating). See lib/mcp/oauth.ts. */
import { limited } from '@/lib/ratelimit';
import { exchange } from '@/lib/mcp/oauth';
import { ipOf, json, preflight } from '../cors';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

export async function POST(req: Request) {
  if (limited(`oauth-token:${ipOf(req)}`, 60, 60_000)) return json({ error: 'slow_down' }, 429);
  const text = await req.text();
  if (text.length > 8000) return json({ error: 'invalid_request' }, 400);
  let form: URLSearchParams;
  if ((req.headers.get('content-type') || '').includes('application/json')) {
    try { form = new URLSearchParams(Object.entries(JSON.parse(text)).map(([k, v]) => [k, String(v)])); } catch { return json({ error: 'invalid_request' }, 400); }
  } else form = new URLSearchParams(text);
  const r = await exchange(form, req.headers.get('authorization'));
  return json(r.body, r.status);
}
