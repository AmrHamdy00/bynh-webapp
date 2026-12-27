ALTER TABLE "mcp_uploads" ALTER COLUMN "data" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mcp_uploads" ADD COLUMN "storage_key" text;