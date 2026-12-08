'use server';
import { requireUser } from '@/lib/auth/session';
import { decideSuggestion } from '@/lib/mcp/suggestions';
import type { FormState } from '../../auth-actions';

/** Approve (applies it to the site) or reject an AI agent's suggestion. Editors and admins. */
export async function decideAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser('editor');
  const approve = form.get('decision') === 'approve';
  const r = await decideSuggestion(Number(form.get('id')), me.id, approve);
  // no revalidatePath here: it would remove this card (and its form) before the result could be shown; the page is
  // dynamic, so going to it reloads the list with the result at the top
  return r.error ? { error: r.error } : { go: `/admin/suggestions/?done=${approve ? 'approved' : 'rejected'}` };
}
