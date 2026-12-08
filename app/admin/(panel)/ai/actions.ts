'use server';
import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db, schema as s } from '@/lib/db';
import { requireUser, audit } from '@/lib/auth/session';
import { cleanText } from '@/lib/sanitize';
import { createMcpToken } from '@/lib/mcp/tokens';

export type KeyState = { error?: string; key?: string; name?: string } | undefined;

/** A new key for an AI agent. Admins only; the key is returned once and never stored in readable form. */
export async function createKeyAction(_: KeyState, form: FormData): Promise<KeyState> {
  const me = await requireUser('admin');
  const name = cleanText(form.get('name'), 80);
  if (!name) return { error: 'اكتب اسماً للمفتاح (مثلاً: Claude — مراجعة السيو الأسبوعية).' };
  const scope = form.get('scope') === 'suggest' ? 'suggest' : 'read';
  const days = [30, 90, 365].includes(Number(form.get('days'))) ? Number(form.get('days')) : null;
  const { id, raw } = await createMcpToken(name, scope, me.id, days);
  await audit(me.id, 'mcp_key.create', { entity: 'mcp_key', entityId: id, data: { name, scope, days } });
  revalidatePath('/admin/ai/');
  return { key: raw, name };
}

export async function revokeKeyAction(form: FormData) {
  const me = await requireUser('admin');
  const id = Number(form.get('id'));
  await db.update(s.mcpTokens).set({ revokedAt: new Date() }).where(eq(s.mcpTokens.id, id));
  await audit(me.id, 'mcp_key.revoke', { entity: 'mcp_key', entityId: id });
  revalidatePath('/admin/ai/');
}
