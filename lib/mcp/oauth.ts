import 'server-only';
import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { and, eq, gt, isNull, lt, notExists, sql } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { hmac, safeEqual, sha256, token } from '@/lib/auth/crypto';
import { cleanText } from '@/lib/sanitize';
import type { McpScope } from './tokens';
export { originOf, resourceOf, SCOPES } from './metadata';

/**
 * "Sign in with your dashboard account" for AI apps (OAuth 2.1, the way claude.ai custom connectors and Claude Code
 * expect an MCP server to work). Flow:
 *   1. the app finds us through /.well-known/oauth-protected-resource and /.well-known/oauth-authorization-server
 *      (served by middleware.ts), registers itself (/oauth/register/), then opens /oauth/authorize/ in the browser;
 *   2. an admin signs in to the dashboard as usual (password + authenticator) and approves it at /admin/connect/,
 *      choosing read or read + suggest;
 *   3. the app swaps the one-time code (PKCE S256 required) for a key at /oauth/token/.
 * The key is an ordinary MCP key (mcp_tokens, listed and revocable at /admin/ai/), valid one hour and renewed with a
 * refresh token that is replaced on every use (90 days without use → sign in again). Only redirect addresses on
 * claude.ai / claude.com (plus MCP_OAUTH_REDIRECT_HOSTS) or this computer (Claude Code) are accepted.
 */
export const ACCESS_TTL = 3600;                         // seconds
const REFRESH_DAYS = 90;
const CODE_MS = 10 * 60_000;
const PENDING_S = 15 * 60;
const PROD = process.env.NODE_ENV === 'production';
const PENDING_COOKIE = PROD ? '__Host-bynh_oauth' : 'bynh_oauth';

/* ───────── addresses ───────── */

/** Where an app may send the browser back to. Anything else is refused at registration. */
export function allowedRedirect(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 500) return false;
  let u: URL; try { u = new URL(raw); } catch { return false; }
  if (u.hash || u.username || u.password) return false;
  const extra = (process.env.MCP_OAUTH_REDIRECT_HOSTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (u.protocol === 'https:') return ['claude.ai', 'claude.com', ...extra].includes(u.hostname);
  // Claude Code and desktop apps listen on this computer for the answer (RFC 8252 loopback redirect)
  return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
}

/* ───────── registration (RFC 7591) ───────── */

export async function registerClient(body: Record<string, unknown>) {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 5 || !uris.every(allowedRedirect))
    return { error: 'invalid_redirect_uri', error_description: 'Only claude.ai / claude.com or localhost redirect addresses are accepted.' } as const;
  const grants = Array.isArray(body.grant_types) ? body.grant_types : ['authorization_code'];
  if (!grants.every((g) => g === 'authorization_code' || g === 'refresh_token'))
    return { error: 'invalid_client_metadata', error_description: 'Supported grant types: authorization_code, refresh_token.' } as const;
  const method = body.token_endpoint_auth_method === 'client_secret_post' || body.token_endpoint_auth_method === 'client_secret_basic'
    ? body.token_endpoint_auth_method : 'none';
  const name = cleanText(body.client_name, 100) || 'AI app';
  const id = 'bynh_client_' + token(16);
  const secret = method === 'none' ? null : 'bynh_cs_' + token(32);
  // housekeeping: registrations nobody ever finished signing in with
  await db.delete(s.oauthClients).where(and(lt(s.oauthClients.createdAt, sql`now() - interval '7 days'`),
    notExists(db.select({ x: sql`1` }).from(s.mcpTokens).where(eq(s.mcpTokens.clientId, s.oauthClients.id))))).catch(() => {});
  await db.insert(s.oauthClients).values({ id, name, redirectUris: uris as string[], secretHash: secret ? sha256(secret) : null });
  return {
    client_id: id, ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}), client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: method,
  };
}

export const getClient = async (id: unknown) =>
  typeof id === 'string' && id.length < 80 ? (await db.select().from(s.oauthClients).where(eq(s.oauthClients.id, id)).limit(1))[0] ?? null : null;

/* ───────── the pending request, between /oauth/authorize/ and the approval page ───────── */

export type PendingRequest = { clientId: string; redirectUri: string; state: string | null; challenge: string; scope: McpScope; at: number };

const seal = (p: PendingRequest) => { const b = Buffer.from(JSON.stringify(p)).toString('base64url'); return `${b}.${hmac('oauth-pending-v1', b)}`; };
function unseal(v: string | undefined): PendingRequest | null {
  if (!v || v.length > 4000) return null;
  const [b, sig] = v.split('.');
  if (!b || !sig || !safeEqual(sig, hmac('oauth-pending-v1', b))) return null;
  try { const p = JSON.parse(Buffer.from(b, 'base64url').toString('utf8')) as PendingRequest; return Date.now() - p.at < PENDING_S * 1000 ? p : null; } catch { return null; }
}
export const pendingCookie = (p: PendingRequest) =>
  `${PENDING_COOKIE}=${seal(p)}; Path=/; Max-Age=${PENDING_S}; HttpOnly; SameSite=Lax${PROD ? '; Secure' : ''}`;
export const readPending = async () => unseal((await cookies()).get(PENDING_COOKIE)?.value);
/** Expired copy of the pending cookie, with the attributes a __Host- cookie needs to be replaced. */
export const clearPendingCookie = () => `${PENDING_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${PROD ? '; Secure' : ''}`;
/**
 * The approval page can't drop the cookie itself (that re-renders it before the browser leaves), so it sends the browser
 * through /oauth/finish/, which drops it and forwards to the app. Signed, and only to allowed addresses: no open redirect.
 */
export const finishUrl = (dest: string) => `/oauth/finish/?${new URLSearchParams({ to: dest, sig: hmac('oauth-finish-v1', dest) })}`;
export const finishTarget = (to: string | null, sig: string | null) =>
  to && sig && safeEqual(sig, hmac('oauth-finish-v1', to)) && allowedRedirect(to) ? to : null;

/** The address the app gets back: ?code=… (or ?error=…) plus its own state and our issuer. */
export function backTo(p: PendingRequest, origin: string, params: Record<string, string>) {
  const u = new URL(p.redirectUri);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (p.state) u.searchParams.set('state', p.state);
  u.searchParams.set('iss', origin);
  return u.toString();
}

export async function issueCode(p: PendingRequest, userId: number, scope: McpScope) {
  const code = token(32);
  await db.insert(s.oauthCodes).values({ codeHash: sha256(code), clientId: p.clientId, userId, redirectUri: p.redirectUri, codeChallenge: p.challenge,
    scope, expiresAt: new Date(Date.now() + CODE_MS) });
  await db.delete(s.oauthCodes).where(lt(s.oauthCodes.expiresAt, sql`now() - interval '1 day'`)).catch(() => {});
  return code;
}

/* ───────── token endpoint ───────── */

type TokenError = { status: number; body: { error: string; error_description?: string } };
const fail = (error: string, error_description?: string, status = 400): TokenError => ({ status, body: { error, ...(error_description ? { error_description } : {}) } });

/** client_id plus, for apps registered with a secret, that secret (form field or HTTP Basic). */
async function authClient(form: URLSearchParams, authz: string | null) {
  let id = form.get('client_id'), secret = form.get('client_secret');
  const basic = authz?.match(/^Basic\s+(\S+)$/i)?.[1];
  if (basic) {
    const [u, p] = Buffer.from(basic, 'base64').toString('utf8').split(':');
    id = decodeURIComponent(u || ''); secret = decodeURIComponent(p || '');
  }
  const c = await getClient(id);
  if (!c) return null;
  if (c.secretHash && !(secret && safeEqual(sha256(secret), c.secretHash))) return null;
  return c;
}

const ACCESS_PREFIX = 'bynh_mcp_', REFRESH_PREFIX = 'bynh_mcr_';
const tokenBody = (access: string, refresh: string, scope: McpScope) =>
  ({ access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope });

export async function exchange(form: URLSearchParams, authz: string | null): Promise<TokenError | { status: 200; body: ReturnType<typeof tokenBody> }> {
  const grant = form.get('grant_type');
  if (grant !== 'authorization_code' && grant !== 'refresh_token') return fail('unsupported_grant_type');
  const client = await authClient(form, authz);
  if (!client) return fail('invalid_client', 'Unknown app or wrong secret.', 401);

  if (grant === 'authorization_code') {
    const code = form.get('code') || '', verifier = form.get('code_verifier') || '';
    if (!code || code.length > 100) return fail('invalid_grant');
    if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return fail('invalid_grant', 'PKCE code_verifier required.');
    // single use: only one request can mark the code used
    const [c] = await db.update(s.oauthCodes).set({ usedAt: new Date() })
      .where(and(eq(s.oauthCodes.codeHash, sha256(code)), isNull(s.oauthCodes.usedAt), gt(s.oauthCodes.expiresAt, new Date()))).returning();
    if (!c || c.clientId !== client.id) return fail('invalid_grant', 'Code unknown, expired or already used.');
    if (form.has('redirect_uri') ? form.get('redirect_uri') !== c.redirectUri : client.redirectUris.length !== 1) return fail('invalid_grant', 'redirect_uri does not match.');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    if (!safeEqual(challenge, c.codeChallenge)) return fail('invalid_grant', 'PKCE check failed.');
    const access = ACCESS_PREFIX + token(32), refresh = REFRESH_PREFIX + token(32);
    await db.insert(s.mcpTokens).values({
      name: `${client.name} (تسجيل دخول)`.slice(0, 120), scope: c.scope, userId: c.userId, tokenHash: sha256(access), hint: access.slice(-4),
      expiresAt: new Date(Date.now() + ACCESS_TTL * 1000), clientId: client.id, refreshHash: sha256(refresh),
      refreshExpiresAt: new Date(Date.now() + REFRESH_DAYS * 86400_000),
    });
    await db.insert(s.auditLog).values({ userId: c.userId, action: 'mcp_oauth.connected', entity: 'oauth_client', entityId: client.id, data: { app: client.name, scope: c.scope } }).catch(() => {});
    return { status: 200, body: tokenBody(access, refresh, c.scope) };
  }

  const old = form.get('refresh_token') || '';
  if (!old.startsWith(REFRESH_PREFIX) || old.length > 120) return fail('invalid_grant');
  const access = ACCESS_PREFIX + token(32), refresh = REFRESH_PREFIX + token(32);
  // rotate: the old refresh token stops working the moment it is used
  const [row] = await db.update(s.mcpTokens).set({
    tokenHash: sha256(access), hint: access.slice(-4), expiresAt: new Date(Date.now() + ACCESS_TTL * 1000),
    refreshHash: sha256(refresh), refreshExpiresAt: new Date(Date.now() + REFRESH_DAYS * 86400_000),
  }).where(and(eq(s.mcpTokens.refreshHash, sha256(old)), eq(s.mcpTokens.clientId, client.id), isNull(s.mcpTokens.revokedAt),
    gt(s.mcpTokens.refreshExpiresAt, new Date()))).returning({ scope: s.mcpTokens.scope });
  if (!row) return fail('invalid_grant', 'Refresh token unknown, expired, revoked or already used.');
  return { status: 200, body: tokenBody(access, refresh, row.scope) };
}
