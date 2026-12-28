ALTER TABLE "bookings" ADD COLUMN "names" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "names" jsonb DEFAULT '[]'::jsonb NOT NULL;