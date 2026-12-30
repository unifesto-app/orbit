CREATE TABLE "event_act_leaves" (
	"event_id" uuid NOT NULL,
	"host_id" uuid NOT NULL,
	"left_by" uuid,
	"left_at" timestamp with time zone NOT NULL,
	CONSTRAINT "event_act_leaves_event_id_host_id_pk" PRIMARY KEY("event_id","host_id")
);
--> statement-breakpoint
ALTER TABLE "event_act_leaves" ADD CONSTRAINT "event_act_leaves_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_act_leaves" ADD CONSTRAINT "event_act_leaves_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_act_leaves" ADD CONSTRAINT "event_act_leaves_left_by_users_id_fk" FOREIGN KEY ("left_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_act_leaves_host_id_index" ON "event_act_leaves" USING btree ("host_id");