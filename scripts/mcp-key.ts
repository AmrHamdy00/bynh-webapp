/**
 * Create an access key for an AI agent (MCP) from the command line: same as the dashboard page "وكلاء الذكاء الاصطناعي".
 *   npm run mcp:key -- "<name>" [read|suggest] [days]        e.g.  npm run mcp:key -- "Claude weekly review" suggest 90
 * Prints the key once. Docker: docker compose exec app npm run mcp:key -- "…" read
 */
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { createHash, randomBytes } from 'node:crypto';
import * as s from '../lib/db/schema';
import { dbUrl, isPooled } from '../lib/db/url';

const [name, scopeArg = 'read', daysArg = '90'] = process.argv.slice(2);
if (!name || !['read', 'suggest'].includes(scopeArg)) {
  console.error('usage: npm run mcp:key -- "<name>" [read|suggest] [days, 0 = never expires]');
  process.exit(1);
}
async function main() {
const client = postgres(dbUrl(true), { max: 1, prepare: !isPooled(dbUrl(true)) });
const db = drizzle(client, { schema: s });
const raw = 'bynh_mcp_' + randomBytes(32).toString('base64url');
const days = Number(daysArg) || 0;
await db.insert(s.mcpTokens).values({ name: name.slice(0, 80), scope: scopeArg as 'read' | 'suggest', tokenHash: createHash('sha256').update(raw).digest('hex'),
  hint: raw.slice(-4), expiresAt: days ? new Date(Date.now() + days * 86400_000) : null });
console.log(`key "${name}" (${scopeArg}${days ? `, expires in ${days} days` : ', never expires'}) — shown once, keep it safe:\n${raw}`);
await client.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
