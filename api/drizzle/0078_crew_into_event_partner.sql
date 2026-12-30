-- EVENT37: Crew is no longer an app of its own; its messages move to Event Partner's inbox, and push tokens for the app
-- that's gone go.
UPDATE "inbox_items" SET "app" = 'launch' WHERE "app" = 'crew';--> statement-breakpoint
DELETE FROM "push_devices" WHERE "app" = 'crew';
