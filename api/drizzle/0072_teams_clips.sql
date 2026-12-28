ALTER TABLE "bookings" ADD COLUMN "team_name" text;--> statement-breakpoint
ALTER TABLE "hosts" ADD COLUMN "clip" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "team_name" text;--> statement-breakpoint
ALTER TABLE "persons" ADD COLUMN "clip" text;--> statement-breakpoint
ALTER TABLE "ticket_types" ADD COLUMN "team" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_one_team" ON "bookings" USING btree ("user_id","event_id") WHERE "bookings"."status" = 'confirmed' and "bookings"."team_name" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_team_name" ON "bookings" USING btree ("event_id",lower("team_name")) WHERE "bookings"."status" = 'confirmed' and "bookings"."team_name" is not null and "bookings"."parent_id" is null;