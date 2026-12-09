/** Shared by the OAuth endpoints: JSON answers that are never cached, readable by browser-based MCP clients too (no cookies involved). */
export const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version' };
export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...CORS } });
export const preflight = () => new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Max-Age': '86400' } });
export const ipOf = (req: Request) => (process.env.TRUST_PROXY === '1' ? req.headers.get('x-real-ip') || 'unknown' : 'local');
