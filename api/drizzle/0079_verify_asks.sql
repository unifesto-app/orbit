DROP INDEX "event_requests_one_open_per_user";--> statement-breakpoint
ALTER TABLE "event_requests" ADD COLUMN "kind" text DEFAULT 'host' NOT NULL;--> statement-breakpoint
ALTER TABLE "event_requests" ADD COLUMN "link" text;--> statement-breakpoint
CREATE UNIQUE INDEX "event_requests_one_verify_per_host" ON "event_requests" USING btree ("host_id") WHERE "event_requests"."kind" = 'verify' and "event_requests"."status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "event_requests_one_open_per_user" ON "event_requests" USING btree ("user_id") WHERE "event_requests"."kind" = 'host' and "event_requests"."status" in ('open', 'changes');