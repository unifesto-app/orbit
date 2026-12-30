ALTER TABLE "event_requests" DROP CONSTRAINT "event_requests_kind";--> statement-breakpoint
ALTER TABLE "event_requests" ADD COLUMN "to_user_id" uuid;--> statement-breakpoint
ALTER TABLE "event_requests" ADD COLUMN "from_user_id" uuid;--> statement-breakpoint
ALTER TABLE "event_requests" ADD COLUMN "why" text;--> statement-breakpoint
ALTER TABLE "event_requests" ADD COLUMN "undone_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hosts" ADD COLUMN "owner_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_requests" ADD CONSTRAINT "event_requests_to_user_id_users_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_requests" ADD CONSTRAINT "event_requests_from_user_id_users_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_requests_one_owner_per_host" ON "event_requests" USING btree ("host_id") WHERE "event_requests"."kind" = 'owner' and "event_requests"."status" = 'open';--> statement-breakpoint
ALTER TABLE "event_requests" ADD CONSTRAINT "event_requests_owner" CHECK (case when "event_requests"."kind" = 'owner' then "event_requests"."host_id" is not null and "event_requests"."to_user_id" is not null and "event_requests"."from_user_id" is not null and "event_requests"."to_user_id" <> "event_requests"."from_user_id" and "event_requests"."status" <> 'changes'
        and ("event_requests"."undone_at" is null or "event_requests"."status" = 'approved')
        and case when "event_requests"."why" is null then "event_requests"."user_id" = "event_requests"."from_user_id" else "event_requests"."why" in ('left', 'unreachable', 'lostAccount') and "event_requests"."user_id" = "event_requests"."to_user_id" end
        else "event_requests"."to_user_id" is null and "event_requests"."from_user_id" is null and "event_requests"."why" is null and "event_requests"."undone_at" is null end);--> statement-breakpoint
ALTER TABLE "event_requests" ADD CONSTRAINT "event_requests_kind" CHECK ("event_requests"."kind" in ('host', 'verify', 'owner'));