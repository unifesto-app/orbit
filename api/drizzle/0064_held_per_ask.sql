ALTER TABLE "payouts" ADD COLUMN "held_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "held_for" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "hold" jsonb;