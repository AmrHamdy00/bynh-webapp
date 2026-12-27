import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { currentSession, can } from '@/lib/auth/session';
import { stagedBytes } from '@/lib/mcp/uploads';

/** An image an AI agent sent with a suggestion, before approval: only signed-in editors (reviewing it) can see it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentSession();
  if (!u || u.stage !== 'full' || !can(u, 'editor')) return new Response('Not found', { status: 404 });
  const id = Number((await params).id);
  const [img] = Number.isInteger(id) ? await db.select({ data: s.mcpUploads.data, storageKey: s.mcpUploads.storageKey, mime: s.mcpUploads.mime }).from(s.mcpUploads).where(eq(s.mcpUploads.id, id)).limit(1) : [];
  if (!img || !/^image\/(jpeg|png|webp|gif)$/.test(img.mime)) return new Response('Not found', { status: 404 });
  const data = await stagedBytes(img);
  if (!data) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(data), { headers: {
    'Content-Type': img.mime, 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'", 'Content-Disposition': 'inline',
  } });
}
