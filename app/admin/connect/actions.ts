'use server';
import { headers } from 'next/headers';
import { requireUser, audit } from '@/lib/auth/session';
import { getClient, readPending, issueCode, backTo, originOf, finishUrl } from '@/lib/mcp/oauth';
import type { FormState } from '../auth-actions';

/** An admin approves (or refuses) an AI app's sign-in request. The app gets a one-time code, never the admin's session. */
export async function decideConnectAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser('admin');
  const p = await readPending();
  if (!p) return { error: 'انتهت مهلة الطلب (15 دقيقة). ارجع إلى التطبيق واضغط «اتصال» مرة أخرى.' };
  const client = await getClient(p.clientId);
  if (!client || !client.redirectUris.includes(p.redirectUri)) return { error: 'هذا التطبيق لم يعد مسجلاً. أعد إضافة الموصل.' };
  const origin = originOf(await headers());
  if (form.get('decision') === 'deny') {
    await audit(me.id, 'mcp_oauth.denied', { entity: 'oauth_client', entityId: client.id, data: { app: client.name } });
    return { go: finishUrl(backTo(p, origin, { error: 'access_denied', error_description: 'The admin refused the request.' })) };
  }
  const scope = form.get('scope') === 'suggest' ? 'suggest' : 'read';
  const code = await issueCode(p, me.id, scope);
  await audit(me.id, 'mcp_oauth.approved', { entity: 'oauth_client', entityId: client.id, data: { app: client.name, scope } });
  return { go: finishUrl(backTo(p, origin, { code })) };
}
