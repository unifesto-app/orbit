CREATE TABLE "event_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"link" text NOT NULL,
	"ratio" text NOT NULL,
	"tone" text NOT NULL,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone NOT NULL,
	"hidden_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	"move_to" text,
	"trash" text[] DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
DROP INDEX "reports_one_open_event";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "after" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "next_event_id" uuid;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "photo_id" uuid;--> statement-breakpoint
ALTER TABLE "event_photos" ADD CONSTRAINT "event_photos_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_photos" ADD CONSTRAINT "event_photos_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_photos" ADD CONSTRAINT "event_photos_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_photos_event_id_index" ON "event_photos" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "event_photos_untidy" ON "event_photos" USING btree ("id") WHERE "event_photos"."move_to" is not null or "event_photos"."trash" <> '{}';--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_next_event_id_events_id_fk" FOREIGN KEY ("next_event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_photo_id_event_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."event_photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reports_one_open_photo" ON "reports" USING btree ("user_id","photo_id") WHERE "reports"."status" = 'open' and "reports"."photo_id" is not null;--> statement-breakpoint
CREATE INDEX "reports_photo_id_index" ON "reports" USING btree ("photo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reports_one_open_event" ON "reports" USING btree ("user_id","event_id") WHERE "reports"."status" = 'open' and "reports"."event_id" is not null and "reports"."subject_user_id" is null and "reports"."photo_id" is null;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_photo_in_event" CHECK ("reports"."photo_id" is null or ("reports"."event_id" is not null and "reports"."subject_user_id" is null));