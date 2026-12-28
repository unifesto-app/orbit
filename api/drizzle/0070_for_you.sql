CREATE TABLE "co_bookings" (
	"from_key" text NOT NULL,
	"to_key" text NOT NULL,
	"people" integer NOT NULL,
	"share" double precision NOT NULL,
	CONSTRAINT "co_bookings_from_key_to_key_pk" PRIMARY KEY("from_key","to_key")
);
--> statement-breakpoint
CREATE TABLE "hidden_hosts" (
	"user_id" uuid NOT NULL,
	"host_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hidden_hosts_user_id_host_id_pk" PRIMARY KEY("user_id","host_id")
);
--> statement-breakpoint
CREATE TABLE "not_for_me" (
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "not_for_me_user_id_event_id_pk" PRIMARY KEY("user_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "pick_log" (
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"day" date NOT NULL,
	"position" integer NOT NULL,
	"why" text,
	"fresh" boolean NOT NULL,
	"shown_at" timestamp with time zone NOT NULL,
	"opened_at" timestamp with time zone,
	CONSTRAINT "pick_log_user_id_event_id_day_pk" PRIMARY KEY("user_id","event_id","day")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "personalise" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "picks_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hidden_hosts" ADD CONSTRAINT "hidden_hosts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hidden_hosts" ADD CONSTRAINT "hidden_hosts_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "not_for_me" ADD CONSTRAINT "not_for_me_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "not_for_me" ADD CONSTRAINT "not_for_me_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pick_log" ADD CONSTRAINT "pick_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pick_log" ADD CONSTRAINT "pick_log_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hidden_hosts_host_id_index" ON "hidden_hosts" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX "not_for_me_event_id_index" ON "not_for_me" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "pick_log_event_id_index" ON "pick_log" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "pick_log_shown_at_index" ON "pick_log" USING btree ("shown_at");