/**
 * End-to-end: "sign in with your dashboard account" (OAuth) for AI apps, through the official MCP client's OAuth code
 * (what claude.ai and Claude Code use) and a real browser that signs in and approves.
 *   npm run admin:create -- oauthe2e "OAuth E2E" admin
 *   ADMIN_USER=oauthe2e ADMIN_PASS='<temporary password>' node tests/mcp-oauth.e2e.mjs
 * Needs a running server (npm start) on localhost:3000 and "127.0.0.1 admin.localhost" in /etc/hosts.
 */
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { authenticator } from 'otplib';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ADMIN = 'http://admin.localhost:3000', PUBLIC = 'http://localhost:3000';
const CALLBACK = 'http://localhost:8765/callback';
const ok = (c, m) => { if (!c) { console.error('✖ ' + m); process.exitCode = 1; } else console.log('✓ ' + m); };
const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } } };
const mcp = (headers = {}) => fetch(`${ADMIN}/api/mcp/`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(init) });
const form = (body) => fetch(`${ADMIN}/oauth/token/`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });

/* discovery */
const r401 = await mcp();
ok(r401.status === 401 && /resource_metadata="http:\/\/admin\.localhost:3000\/\.well-known\/oauth-protected-resource\/api\/mcp"/.test(r401.headers.get('www-authenticate') || ''), '401 points to the sign-in metadata');
const prm = await (await fetch(`${ADMIN}/.well-known/oauth-protected-resource/api/mcp`)).json();
ok(prm.resource === `${ADMIN}/api/mcp` && prm.authorization_servers[0] === ADMIN, 'protected-resource metadata');
const asm = await (await fetch(`${ADMIN}/.well-known/oauth-authorization-server`)).json();
ok(asm.code_challenge_methods_supported.includes('S256') && asm.registration_endpoint.endsWith('/oauth/register/'), 'authorization-server metadata');
for (const p of ['/.well-known/oauth-authorization-server', '/oauth/token/', '/oauth/register/', '/oauth/authorize/'])
  ok((await fetch(PUBLIC + p, { redirect: 'manual' })).status === 404, `public host hides ${p}`);

/* registration rules */
const reg = (uris, extra = {}) => fetch(`${ADMIN}/oauth/register/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'x', redirect_uris: uris, ...extra }) });
ok((await reg(['https://evil.example/cb'])).status === 400, 'registration refuses a foreign redirect address');
ok((await reg(['https://claude.ai.evil.example/cb'])).status === 400, 'registration refuses a look-alike host');
ok((await reg(['https://claude.ai/api/mcp/auth_callback'])).status === 201, 'registration accepts claude.ai');

/* the official client: discovery → registration → browser approval */
const store = {};
const provider = {
  get redirectUrl() { return CALLBACK; },
  get clientMetadata() { return { client_name: 'E2E Claude', redirect_uris: [CALLBACK], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'suggest' }; },
  clientInformation: () => store.client, saveClientInformation: (c) => { store.client = c; },
  tokens: () => store.tokens, saveTokens: (t) => { store.tokens = t; },
  redirectToAuthorization: (u) => { store.authUrl = u.toString(); },
  saveCodeVerifier: (v) => { store.verifier = v; }, codeVerifier: () => store.verifier,
};
let transport = new StreamableHTTPClientTransport(new URL(`${ADMIN}/api/mcp/`), { authProvider: provider });
let threw = null;
try { await new Client({ name: 'e2e', version: '1' }).connect(transport); } catch (e) { threw = e; }
ok(threw instanceof UnauthorizedError && store.client?.client_id && store.authUrl?.includes('/oauth/authorize/'), 'client discovered, registered and was sent to sign in');

// many calls without any key (discovery) must not lock anyone out
for (let i = 0; i < 25; i++) await mcp();

// stands in for the app's own callback page (Claude Code listens on this computer the same way)
const cbServer = createServer((_, res) => res.end('ok')).listen(8765);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
await p.goto(store.authUrl);
await p.waitForURL(/\/admin\/login\//);
ok(true, 'not signed in → dashboard sign-in page');
const NEWPASS = 'Bayyen#Strong-Pass-2026';
await p.fill('#u', process.env.ADMIN_USER); await p.fill('#p', process.env.ADMIN_PASS); await p.click('button[type=submit]');
await p.waitForURL(/setup-2fa/);
const secret = (await p.textContent('.secret')).replace(/\s/g, '');
await p.fill('#c', authenticator.generate(secret)); await p.click('button[type=submit]');
await p.waitForSelector('.codes'); await p.click('text=متابعة إلى لوحة التحكم'); await p.waitForURL(/account/);
await p.fill('#cur', process.env.ADMIN_PASS); await p.fill('#nw', NEWPASS); await p.fill('#cf', NEWPASS); await p.click('form:has(#nw) button[type=submit]');
await p.waitForSelector('.msg.ok');
await p.goto(`${ADMIN}/admin/`);
await p.waitForURL(/\/admin\/connect\//);
ok(await p.isVisible('text=E2E Claude'), 'after signing in, the approval page shows the waiting app');
await p.check('input[value=suggest]');
const cb = p.waitForURL((u) => u.toString().startsWith(CALLBACK)).then(() => ({ url: () => p.url() }));
await p.click('button:has-text("السماح")');
const back = new URL((await cb).url());
ok(back.searchParams.get('code') && back.searchParams.get('iss') === ADMIN, 'approval sends the browser back with a code and the issuer');
const code = back.searchParams.get('code');

await transport.finishAuth(code);
ok(store.tokens?.access_token?.startsWith('bynh_mcp_') && store.tokens.refresh_token?.startsWith('bynh_mcr_') && store.tokens.scope === 'suggest', 'code → key + refresh token (scope suggest)');
const reuse = await form({ grant_type: 'authorization_code', code, code_verifier: store.verifier, redirect_uri: CALLBACK, client_id: store.client.client_id });
ok(reuse.status === 400 && (await reuse.json()).error === 'invalid_grant', 'a code works only once');

transport = new StreamableHTTPClientTransport(new URL(`${ADMIN}/api/mcp/`), { authProvider: provider });
const c = new Client({ name: 'e2e', version: '1' });
await c.connect(transport);
const tools = (await c.listTools()).tools.map((t) => t.name);
ok(tools.length > 5 && tools.some((t) => t.startsWith('suggest_')), `connected with the signed-in key (${tools.length} tools, suggest tools included)`);
await c.close();

/* refresh: rotating */
const oldAccess = store.tokens.access_token, oldRefresh = store.tokens.refresh_token;
const rr = await form({ grant_type: 'refresh_token', refresh_token: oldRefresh, client_id: store.client.client_id });
const fresh = await rr.json();
ok(rr.status === 200 && fresh.access_token !== oldAccess && fresh.refresh_token !== oldRefresh, 'refresh gives a new key and a new refresh token');
ok((await mcp({ Authorization: `Bearer ${oldAccess}` })).status === 401, 'the replaced key stops working');
ok((await mcp({ Authorization: `Bearer ${fresh.access_token}` })).status === 200, 'the new key works');
ok((await form({ grant_type: 'refresh_token', refresh_token: oldRefresh, client_id: store.client.client_id })).status === 400, 'a used refresh token is refused');
ok((await form({ grant_type: 'refresh_token', refresh_token: fresh.refresh_token, client_id: 'bynh_client_other' })).status === 401, 'another app cannot use the refresh token');

/* bad requests */
const plain = (q) => fetch(`${ADMIN}/oauth/authorize/?${new URLSearchParams(q)}`, { redirect: 'manual' });
ok((await plain({ client_id: 'nope', redirect_uri: CALLBACK, response_type: 'code' })).status === 400, 'unknown app → error page, no redirect');
ok((await plain({ client_id: store.client.client_id, redirect_uri: 'https://claude.ai/other', response_type: 'code' })).status === 400, 'unregistered return address → error page, no redirect');
const noPkce = await plain({ client_id: store.client.client_id, redirect_uri: CALLBACK, response_type: 'code', state: 's1' });
ok(noPkce.status === 302 && /error=invalid_request/.test(noPkce.headers.get('location')) && /state=s1/.test(noPkce.headers.get('location')), 'missing PKCE → error back to the app');

/* refusal, then a wrong verifier */
const verifier = randomBytes(32).toString('base64url'), challenge = createHash('sha256').update(verifier).digest('base64url');
const q = { client_id: store.client.client_id, redirect_uri: CALLBACK, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'z' };
await p.goto(`${ADMIN}/oauth/authorize/?${new URLSearchParams(q)}`); await p.waitForURL(/\/admin\/connect\//);
const cb2 = p.waitForURL((u) => u.toString().startsWith(CALLBACK)).then(() => ({ url: () => p.url() }));
await p.click('button:has-text("رفض")');
ok(new URL((await cb2).url()).searchParams.get('error') === 'access_denied', 'refusing sends access_denied back');
await p.goto(`${ADMIN}/oauth/authorize/?${new URLSearchParams(q)}`); await p.waitForURL(/\/admin\/connect\//);
const cb3 = p.waitForURL((u) => u.toString().startsWith(CALLBACK)).then(() => ({ url: () => p.url() }));
await p.click('button:has-text("السماح")');
const code3 = new URL((await cb3).url()).searchParams.get('code');
ok((await form({ grant_type: 'authorization_code', code: code3, code_verifier: randomBytes(32).toString('base64url'), redirect_uri: CALLBACK, client_id: store.client.client_id })).status === 400, 'wrong PKCE verifier → refused');

/* dashboard: listed, revocable */
await p.goto(`${ADMIN}/admin/ai/`);
ok(await p.isVisible('text=E2E Claude (تسجيل دخول)'), 'the connection is listed in the dashboard');
ok(await p.isVisible(`input[value="${ADMIN}/api/mcp/"]`), 'the keys page shows the plain address to add');
await p.locator('tr', { hasText: 'E2E Claude (تسجيل دخول)' }).first().locator('button:has-text("إلغاء")').click();
await p.waitForTimeout(800);
ok((await mcp({ Authorization: `Bearer ${fresh.access_token}` })).status === 401, 'revoked in the dashboard → key refused');
ok((await form({ grant_type: 'refresh_token', refresh_token: fresh.refresh_token, client_id: store.client.client_id })).status === 400, 'revoked → refresh refused');
await b.close();
cbServer.close();
