import { landingResponse } from '@/lib/landing';

/** A published campaign page. Internal: middleware.ts rewrites /<slug>/ here and refuses direct requests. */
export const dynamic = 'force-dynamic';
export const GET = async (_: Request, { params }: { params: Promise<{ id: string }> }) => landingResponse(Number((await params).id));
