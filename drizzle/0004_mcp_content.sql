CREATE TABLE "mcp_uploads" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_id" integer,
	"filename" text NOT NULL,
	"alt" text DEFAULT '' NOT NULL,
	"mime" text NOT NULL,
	"width" integer,
	"height" integer,
	"bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"media_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mcp_uploads" ADD CONSTRAINT "mcp_uploads_token_id_mcp_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."mcp_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_uploads" ADD CONSTRAINT "mcp_uploads_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Rows made here (dashboard, approved AI suggestions) get ids from 1,000,000 up, far above WordPress's own ids, so an
-- article, tag or image added later on WordPress and brought in by the sync can never land on the same id.
SELECT setval(pg_get_serial_sequence('posts', 'id'), greatest((SELECT max(id) FROM posts), 999999));--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('media', 'id'), greatest((SELECT max(id) FROM media), 999999));--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('tags', 'id'), greatest((SELECT max(id) FROM tags), 999999));--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('categories', 'id'), greatest((SELECT max(id) FROM categories), 999999));
