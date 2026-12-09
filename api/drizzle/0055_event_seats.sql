DROP INDEX "team_roles_one_open_per_contact";--> statement-breakpoint
DROP INDEX "team_roles_one_open_per_person";--> statement-breakpoint
ALTER TABLE "team_roles" ADD COLUMN "event_id" uuid;--> statement-breakpoint
ALTER TABLE "team_roles" ADD CONSTRAINT "team_roles_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "team_roles_one_open_per_event_contact" ON "team_roles" USING btree ("event_id","contact") WHERE "team_roles"."ended_at" is null and "team_roles"."event_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "team_roles_one_open_per_event_person" ON "team_roles" USING btree ("event_id","user_id") WHERE "team_roles"."ended_at" is null and "team_roles"."user_id" is not null and "team_roles"."event_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "team_roles_one_lead_per_event" ON "team_roles" USING btree ("event_id") WHERE "team_roles"."ended_at" is null and "team_roles"."role" = 'lead';--> statement-breakpoint
CREATE INDEX "team_roles_event_id_index" ON "team_roles" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_roles_one_open_per_contact" ON "team_roles" USING btree ("host_id","contact") WHERE "team_roles"."ended_at" is null and "team_roles"."event_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "team_roles_one_open_per_person" ON "team_roles" USING btree ("host_id","user_id") WHERE "team_roles"."ended_at" is null and "team_roles"."user_id" is not null and "team_roles"."event_id" is null;--> statement-breakpoint
ALTER TABLE "team_roles" ADD CONSTRAINT "team_roles_role_scope" CHECK (("team_roles"."role" = 'admin' and "team_roles"."event_id" is null) or ("team_roles"."role" = 'lead' and "team_roles"."event_id" is not null) or "team_roles"."role" = 'crew');