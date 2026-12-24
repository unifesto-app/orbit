ALTER TABLE "events" ADD COLUMN "cancelled_as" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cancel_charge_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_cancelled_as" CHECK ("events"."cancelled_as" in ('host', 'orbit'));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_cancel_charge" CHECK ("events"."cancel_charge_paise" >= 0);