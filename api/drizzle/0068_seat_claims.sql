ALTER TABLE "bookings" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "claim_link" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "passed_to" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_parent_id_bookings_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_passed_to_bookings_id_fk" FOREIGN KEY ("passed_to") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_parent_id_index" ON "bookings" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_claim_link_unique" UNIQUE("claim_link");