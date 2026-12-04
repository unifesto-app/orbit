ALTER TABLE "users" ADD COLUMN "waitlisted_at" timestamp with time zone;--> statement-breakpoint
-- The waitlist merges into matching accounts by phone (owner, 4 Dec 2026): a blank name or date of birth is filled, one
-- already set is kept. Waitlist rows with no account, and every email-only row, go with the table.
UPDATE "users" u SET "name" = coalesce(nullif(u."name", ''), i."name"), "dob" = coalesce(u."dob", i."dob"), "waitlisted_at" = i."created_at" FROM "interest" i WHERE i."phone" = u."phone" AND u."deleted_at" IS NULL;--> statement-breakpoint
DROP TABLE "interest" CASCADE;--> statement-breakpoint
ALTER TABLE "visit" DROP COLUMN "started";--> statement-breakpoint
ALTER TABLE "visit" DROP COLUMN "code";--> statement-breakpoint
ALTER TABLE "visit" DROP COLUMN "joined";
