ALTER TABLE "events" ADD COLUMN "venue_host_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_venue_host_id_venues_host_id_fk" FOREIGN KEY ("venue_host_id") REFERENCES "public"."venues"("host_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- API25: events that asked a venue before this column. The latest ask's venue (at one instant the live one), if the event is
-- still there: a live ask says so (another place ends it), else the same city and the place
-- ids when both have one, or the venue's name.
UPDATE "events" e SET "venue_host_id" = a."venue_host_id"
FROM (
  SELECT DISTINCT ON ("event_id") "event_id", "venue_host_id", "status" FROM "venue_asks"
  ORDER BY "event_id", "asked_at" DESC, ("status" IN ('asked', 'held')) DESC
) a
JOIN "venues" v ON v."host_id" = a."venue_host_id"
JOIN "hosts" h ON h."id" = a."venue_host_id"
WHERE a."event_id" = e."id" AND e."venue" IS NOT NULL
  AND (a."status" IN ('asked', 'held') OR lower(btrim(e."city")) = lower(btrim(h."city")) AND CASE
    WHEN e."place_id" IS NOT NULL AND v."place_id" IS NOT NULL THEN e."place_id" = v."place_id"
    ELSE lower(e."venue") = lower(h."name") END);
