CREATE TABLE "analytics_daily" (
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"visitors" integer DEFAULT 0 NOT NULL,
	"sessions" integer DEFAULT 0 NOT NULL,
	"n1" bigint DEFAULT 0 NOT NULL,
	"n2" bigint DEFAULT 0 NOT NULL,
	"n3" bigint DEFAULT 0 NOT NULL,
	"label" text,
	"last_at" timestamp with time zone,
	CONSTRAINT "analytics_daily_day_kind_key_pk" PRIMARY KEY("day","kind","key")
);
--> statement-breakpoint
CREATE TABLE "analytics_state" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"rolled_through" date,
	"pruned_before" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "analytics_daily_kind_day_idx" ON "analytics_daily" USING btree ("kind","day");