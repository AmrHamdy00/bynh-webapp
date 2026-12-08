'use server';
import { requireUser } from '@/lib/auth/session';
import { decideSuggestion } from '@/lib/mcp/suggestions';
import type { FormState } from '../../auth-actions';

/**
 * Approve (applies it to the site) or reject an AI agent's suggestion. Editors and admins.
 * decision: approve | publish (new article: publish now) | draft (new article: save as a draft) | reject
 */
export async function decideAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser('editor');
  const d = String(form.get('decision'));
  const approve = d === 'approve' || d === 'publish' || d === 'draft';
  const r = await decideSuggestion(Number(form.get('id')), me, approve, { publish: d === 'publish' ? true : d === 'draft' ? false : undefined });
  // no revalidatePath here: it would remove this card (and its form) before the result could be shown; the page is
  // dynamic, so going to it reloads the list with the result at the top
  if (r.error) return { error: r.error };
  return { go: `/admin/suggestions/?done=${approve ? 'approved' : 'rejected'}${r.postId && approve ? `&post=${r.postId}` : ''}` };
}
