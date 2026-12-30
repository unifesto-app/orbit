CREATE TABLE "live_activity_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"app" text NOT NULL,
	"env" text NOT NULL,
	"kind" text NOT NULL,
	"on_id" uuid,
	"token" text,
	"starts_at" timestamp with time zone,
	"sent" text,
	"sent_at" timestamp with time zone,
	"seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "live_activity_tokens_token_unique" UNIQUE("token"),
	CONSTRAINT "live_activity_tokens_whole" CHECK (("live_activity_tokens"."kind" = 'started') = ("live_activity_tokens"."token" is null) and ("live_activity_tokens"."kind" = 'start') = ("live_activity_tokens"."on_id" is null))
);
--> statement-breakpoint
ALTER TABLE "live_activity_tokens" ADD CONSTRAINT "live_activity_tokens_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_activity_tokens_session_id_index" ON "live_activity_tokens" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "live_activity_tokens_started_once" ON "live_activity_tokens" USING btree ("session_id","on_id") WHERE "live_activity_tokens"."kind" = 'started';