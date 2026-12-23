CREATE TABLE "venue_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"venue_host_id" uuid NOT NULL,
	"units" jsonb NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"note" text,
	"status" text DEFAULT 'asked' NOT NULL,
	"reason" text,
	"asked_by" uuid NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venue_asks_ends_after_starts" CHECK ("venue_asks"."ends_at" > "venue_asks"."starts_at"),
	CONSTRAINT "venue_asks_status" CHECK ("venue_asks"."status" in ('asked', 'held', 'declined', 'withdrawn', 'ended'))
);
--> statement-breakpoint
ALTER TABLE "station_claims" ADD COLUMN "ask_id" uuid;--> statement-breakpoint
ALTER TABLE "venue_asks" ADD CONSTRAINT "venue_asks_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_asks" ADD CONSTRAINT "venue_asks_venue_host_id_venues_host_id_fk" FOREIGN KEY ("venue_host_id") REFERENCES "public"."venues"("host_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_asks" ADD CONSTRAINT "venue_asks_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_asks" ADD CONSTRAINT "venue_asks_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "venue_asks_one_live" ON "venue_asks" USING btree ("event_id") WHERE "venue_asks"."status" in ('asked', 'held');--> statement-breakpoint
CREATE INDEX "venue_asks_event_id_asked_at_index" ON "venue_asks" USING btree ("event_id","asked_at");--> statement-breakpoint
CREATE INDEX "venue_asks_venue_host_id_status_asked_at_index" ON "venue_asks" USING btree ("venue_host_id","status","asked_at");--> statement-breakpoint
ALTER TABLE "station_claims" ADD CONSTRAINT "station_claims_ask_id_venue_asks_id_fk" FOREIGN KEY ("ask_id") REFERENCES "public"."venue_asks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "station_claims_ask_id_index" ON "station_claims" USING btree ("ask_id") WHERE "station_claims"."ask_id" is not null;--> statement-breakpoint
ALTER TABLE "station_claims" ADD CONSTRAINT "station_claims_ask_blocks" CHECK ("station_claims"."ask_id" is null or "station_claims"."kind" = 'block');