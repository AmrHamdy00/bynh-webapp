import 'server-only';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { limited } from '@/lib/ratelimit';
import { verifyMcpToken } from './tokens';
import { buildMcpServer } from './server';
import { originOf } from './metadata';

/**
 * HTTP side of the MCP server (Streamable HTTP, stateless: one short-lived server per request, JSON answers).
 * Only on the admin host (middleware.ts). The key comes in "Authorization: Bearer <key>" (Claude Code, the Claude API,
 * most clients) or in the address, /api/mcp/<key>/, for clients that can only be given a URL (claude.ai custom connectors).
 * Optional network allow-list: MCP_ALLOWED_IPS="1.2.3.4,5.6.7.8" (separate from the dashboard's ADMIN_ALLOWED_IPS,
 * because agents run on other machines than the editors' browsers).
 * Limits: 120 calls a minute per key; 20 bad keys per 10 minutes per IP, then that IP is refused for a while.
 */
const g = globalThis as unknown as { __bynhMcpBad?: Map<string, number[]> };
const bad: Map<string, number[]> = (g.__bynhMcpBad ??= new Map());

const err = (status: number, message: string, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message }, id: null }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });

export async function handleMcp(req: Request, keyInPath?: string) {
  const ip = process.env.TRUST_PROXY === '1' ? (req.headers.get('x-real-ip') || 'unknown') : 'local';
  const allow = (process.env.MCP_ALLOWED_IPS || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (allow.length && !allow.includes(ip)) return err(403, 'Not allowed from this network.');
  if (req.method !== 'POST') return err(405, 'Use POST (stateless Streamable HTTP).', { Allow: 'POST' });

  const now = Date.now(), recent = (bad.get(ip) || []).filter((t) => now - t < 600_000);
  if (recent.length >= 20) return err(429, 'Too many failed attempts from this network. Try again later.');
  const header = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  // a key from "sign in" (Authorization header) wins over an old key left in the address
  const key = (await verifyMcpToken(header)) || (await verifyMcpToken(keyInPath));
  if (!key) {
    // only a wrong key counts towards the lock-out: apps first call without one to discover the sign-in (OAuth)
    if (header || keyInPath) { bad.set(ip, [...recent, now]); if (bad.size > 10_000) bad.clear(); }
    // tells claude.ai / Claude Code where to sign in (lib/mcp/oauth.ts)
    const meta = `${originOf(req)}/.well-known/oauth-protected-resource/api/mcp`;
    return err(401, 'Missing, wrong, expired or revoked key. Sign in (OAuth) or use a key from the dashboard.',
      { 'WWW-Authenticate': `Bearer realm="bynh-mcp", resource_metadata="${meta}"` });
  }
  if (limited(`mcp:${key.id}`, 120, 60_000)) return err(429, 'Slow down: 120 calls a minute per key.', { 'Retry-After': '30' });

  const server = buildMcpServer(key);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 12_000_000 });   // articles with images
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req, { authInfo: { token: 'redacted', clientId: String(key.id), scopes: [key.scope] } });
    res.headers.set('Cache-Control', 'no-store');
    return res;
  } finally {
    server.close().catch(() => {});
  }
}
