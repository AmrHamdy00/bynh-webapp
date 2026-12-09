/** OAuth discovery documents for the MCP server (no database, safe to import from middleware). See lib/mcp/oauth.ts. */
export const SCOPES = ['read', 'suggest'] as const;

/** https://admin.bynh.sa — taken from the request's host (middleware only lets admin hosts through). */
export function originOf(req: Request | Headers) {
  const h = req instanceof Headers ? req : req.headers;
  const host = (h.get('host') || '').toLowerCase();
  const local = /^(admin\.)?localhost(:\d+)?$|^127\.0\.0\.1(:\d+)?$/.test(host);
  return `${local ? 'http' : 'https'}://${host}`;
}
export const resourceOf = (origin: string) => `${origin}/api/mcp`;

export function protectedResourceMetadata(origin: string) {
  return { resource: resourceOf(origin), authorization_servers: [origin], scopes_supported: SCOPES, bearer_methods_supported: ['header'],
    resource_name: 'bynh.sa — SEO and blog (MCP)' };
}
export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize/`,
    token_endpoint: `${origin}/oauth/token/`,
    registration_endpoint: `${origin}/oauth/register/`,
    scopes_supported: SCOPES,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  };
}

