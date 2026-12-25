ALTER TABLE "broadcasts" ADD COLUMN "idem_key" uuid;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "idem_key" uuid;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "idem_key" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "broadcasts_one_per_key" ON "broadcasts" USING btree ("created_by","idem_key") WHERE "broadcasts"."idem_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "payouts_one_per_key" ON "payouts" USING btree ("asked_by","idem_key") WHERE "payouts"."idem_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "refunds_one_per_key" ON "refunds" USING btree ("by","idem_key") WHERE "refunds"."idem_key" is not null;