/** MCP endpoint for AI agents: https://admin.<site>/api/mcp/ with "Authorization: Bearer <key>". See docs/MCP.md. */
import { handleMcp } from '@/lib/mcp/handler';
export const dynamic = 'force-dynamic';
export const POST = (req: Request) => handleMcp(req);
export const GET = (req: Request) => handleMcp(req);
export const DELETE = (req: Request) => handleMcp(req);
