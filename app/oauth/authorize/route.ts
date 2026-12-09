/**
 * OAuth authorization endpoint. Checks the request, remembers it in a signed 15-minute cookie and sends the browser to
 * the dashboard's approval page (/admin/connect/), where an admin signs in and approves or refuses. Problems with the
 * app or its return address are shown here and never redirected (no open redirect). See lib/mcp/oauth.ts.
 */
import { getClient, originOf, pendingCookie, resourceOf, backTo, type PendingRequest } from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';

const page = (title: string, body: string, status = 200, extra: Record<string, string> = {}) =>
  new Response(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${extra.refresh ? `<meta http-equiv="refresh" content="0;url=${extra.refresh}">` : ''}
<style>body{font-family:system-ui,sans-serif;background:#f4f7f9;color:#15202b;display:grid;place-items:center;min-height:100vh;margin:0}
main{background:#fff;padding:28px 32px;border-radius:12px;max-width:440px;box-shadow:0 2px 12px #0001}h1{font-size:20px;color:#083A51;margin:0 0 10px}a{color:#1565C0}</style>
</head><body><main><h1>${title}</h1>${body}</main></body></html>`, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', ...(extra.cookie ? { 'Set-Cookie': extra.cookie } : {}) },
  });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const origin = originOf(req);
  const client = await getClient(q.get('client_id'));
  if (!client) return page('تطبيق غير معروف', '<p>هذا الطلب لا يخص تطبيقاً مسجلاً. أعد إضافة الموصل من التطبيق.</p>', 400);
  const redirectUri = q.get('redirect_uri') || (client.redirectUris.length === 1 ? client.redirectUris[0] : '');
  if (!client.redirectUris.includes(redirectUri)) return page('عنوان رجوع غير مسموح', '<p>عنوان الرجوع لا يطابق ما سجّله التطبيق.</p>', 400);

  const scopeAsked = (q.get('scope') || '').split(/\s+/).filter(Boolean);
  const p: PendingRequest = { clientId: client.id, redirectUri, state: q.get('state'), challenge: q.get('code_challenge') || '',
    scope: scopeAsked.includes('suggest') ? 'suggest' : 'read', at: Date.now() };
  const error = (code: string, description: string) => Response.redirect(backTo(p, origin, { error: code, error_description: description }), 302);
  if (q.get('response_type') !== 'code') return error('unsupported_response_type', 'Only response_type=code.');
  if (q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(p.challenge)) return error('invalid_request', 'PKCE with S256 is required.');
  if (p.state && p.state.length > 500) return error('invalid_request', 'state too long.');
  if (scopeAsked.some((x) => x !== 'read' && x !== 'suggest')) return error('invalid_scope', 'Scopes: read, suggest.');
  const resource = q.get('resource');
  if (resource && !resource.replace(/\/+$/, '').startsWith(resourceOf(origin))) return error('invalid_target', 'Unknown resource.');

  // a page of our own (not a redirect) so the dashboard's SameSite=Strict sign-in cookie is sent on the next step
  return page('جارٍ التحويل…', '<p><a href="/admin/connect/">متابعة إلى لوحة التحكم</a></p>', 200, { refresh: '/admin/connect/', cookie: pendingCookie(p) });
}
