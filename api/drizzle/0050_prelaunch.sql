ALTER TABLE "users" ADD COLUMN "waitlisted_at" timestamp with time zone;--> statement-breakpoint
-- The waitlist merges into matching accounts by phone (owner, 4 Dec 2026): a blank name or date of birth is filled, one
-- already set is kept. Waitlist rows with no account go with the table.
UPDATE "users" u SET "name" = coalesce(nullif(u."name", ''), i."name"), "dob" = coalesce(u."dob", i."dob"), "waitlisted_at" = i."created_at" FROM "interest" i WHERE i."phone" = u."phone" AND u."deleted_at" IS NULL;--> statement-breakpoint
-- The first waitlist (before 18 Nov 2026) kept an email only: matched by it, for accounts the phone didn't match. An
-- email isn't unique there (a family may share one), so its earliest row is used.
UPDATE "users" u SET "name" = coalesce(nullif(u."name", ''), i."name"), "dob" = coalesce(u."dob", i."dob"), "waitlisted_at" = i."created_at" FROM (SELECT DISTINCT ON ("email") "email", "name", "dob", "created_at" FROM "interest" WHERE "phone" IS NULL AND "email" IS NOT NULL ORDER BY "email", "created_at") i WHERE i."email" = u."email" AND u."waitlisted_at" IS NULL AND u."deleted_at" IS NULL;--> statement-breakpoint
DROP TABLE "interest" CASCADE;--> statement-breakpoint
ALTER TABLE "visit" DROP COLUMN "started";--> statement-breakpoint
ALTER TABLE "visit" DROP COLUMN "code";--> statement-breakpoint
ALTER TABLE "visit" DROP COLUMN "joined";
