import { landingResponse } from '@/lib/landing';
import { checkPreviewToken } from '@/lib/preview';

/** A campaign page as saved, draft or not, with a signed 30-minute link from the dashboard. */
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!checkPreviewToken(`landing-${id}`, new URL(req.url).searchParams.get('t') ?? undefined)) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return landingResponse(id, true);
}
