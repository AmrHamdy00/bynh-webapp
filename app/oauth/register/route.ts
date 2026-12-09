/** OAuth dynamic client registration (RFC 7591): how claude.ai and Claude Code introduce themselves. See lib/mcp/oauth.ts. */
import { limited } from '@/lib/ratelimit';
import { registerClient } from '@/lib/mcp/oauth';
import { ipOf, json, preflight } from '../cors';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

export async function POST(req: Request) {
  if (limited(`oauth-reg:${ipOf(req)}`, 30, 60 * 60_000)) return json({ error: 'slow_down', error_description: 'Too many registrations.' }, 429);
  const text = await req.text();
  if (text.length > 8000) return json({ error: 'invalid_client_metadata' }, 400);
  let body: Record<string, unknown>;
  try { body = JSON.parse(text); } catch { return json({ error: 'invalid_client_metadata', error_description: 'JSON body expected.' }, 400); }
  if (!body || typeof body !== 'object') return json({ error: 'invalid_client_metadata' }, 400);
  const r = await registerClient(body);
  return 'error' in r ? json(r, 400) : json(r, 201);
}
