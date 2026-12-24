CREATE TABLE "event_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"every" text NOT NULL,
	"until" timestamp with time zone,
	"count" integer,
	"anchor" timestamp with time zone NOT NULL,
	"shift_ms" bigint DEFAULT 0 NOT NULL,
	"length_ms" bigint NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_series_every" CHECK ("event_series"."every" in ('week', 'month')),
	CONSTRAINT "event_series_one_end" CHECK (("event_series"."until" is null) <> ("event_series"."count" is null)),
	CONSTRAINT "event_series_count" CHECK ("event_series"."count" is null or "event_series"."count" between 2 and 52)
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_index" integer;--> statement-breakpoint
ALTER TABLE "event_series" ADD CONSTRAINT "event_series_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_series" ADD CONSTRAINT "event_series_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_series_id_event_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."event_series"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_series_index" UNIQUE("series_id","series_index");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_series_both" CHECK (("events"."series_id" is null) = ("events"."series_index" is null));