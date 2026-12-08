/** MCP endpoint with the key in the address, for clients that only take a URL (claude.ai custom connectors). See docs/MCP.md. */
import { handleMcp } from '@/lib/mcp/handler';
export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ key: string }> };
export const POST = async (req: Request, { params }: Ctx) => handleMcp(req, (await params).key);
export const GET = async (req: Request, { params }: Ctx) => handleMcp(req, (await params).key);
export const DELETE = async (req: Request, { params }: Ctx) => handleMcp(req, (await params).key);
