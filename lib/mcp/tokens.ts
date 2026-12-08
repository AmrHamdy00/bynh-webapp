import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { sha256, token } from '@/lib/auth/crypto';

/**
 * Access keys for AI agents (MCP). A key looks like `bynh_mcp_<43 random characters>` (256 bits). Only its SHA-256 is
 * stored, so a database leak does not leak keys; the key is shown once, when it is created.
 *   read     → every read tool (articles, pages, audits, redirects, traffic)
 *   suggest  → read + propose changes, which wait for an editor's approval in the dashboard
 */
export type McpScope = 'read' | 'suggest';
export type McpKey = { id: number; name: string; scope: McpScope; userId: number | null };

const PREFIX = 'bynh_mcp_';

export async function createMcpToken(name: string, scope: McpScope, userId: number, days: number | null) {
  const raw = PREFIX + token(32);
  const expiresAt = days ? new Date(Date.now() + days * 86400_000) : null;
  const [row] = await db.insert(s.mcpTokens).values({ name, scope, userId, tokenHash: sha256(raw), hint: raw.slice(-4), expiresAt })
    .returning({ id: s.mcpTokens.id });
  return { id: row.id, raw };
}

const g = globalThis as unknown as { __bynhMcpSeen?: Map<number, number> };
const seen: Map<number, number> = (g.__bynhMcpSeen ??= new Map());

/** The key behind a raw token, or null (unknown, revoked or expired). */
export async function verifyMcpToken(raw: string | null | undefined): Promise<McpKey | null> {
  if (!raw || !raw.startsWith(PREFIX) || raw.length > 120) return null;
  const [row] = await db.select().from(s.mcpTokens).where(and(eq(s.mcpTokens.tokenHash, sha256(raw)), isNull(s.mcpTokens.revokedAt))).limit(1);
  if (!row || (row.expiresAt && row.expiresAt < new Date())) return null;
  // last-used time, at most once a minute per key
  if (Date.now() - (seen.get(row.id) || 0) > 60_000) {
    seen.set(row.id, Date.now());
    db.update(s.mcpTokens).set({ lastUsedAt: new Date() }).where(eq(s.mcpTokens.id, row.id)).catch(() => {});
  }
  return { id: row.id, name: row.name, scope: row.scope, userId: row.userId };
}
