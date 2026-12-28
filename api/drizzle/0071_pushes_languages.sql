ALTER TABLE "events" ADD COLUMN "languages" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "saves" ADD COLUMN "waits" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "saves_waiting" ON "saves" USING btree ("event_id") WHERE "saves"."waits";--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_languages" CHECK ("events"."languages" <@ array['telugu', 'hindi', 'english', 'urdu', 'none']::text[] and (not 'none' = any("events"."languages") or cardinality("events"."languages") = 1));--> statement-breakpoint
-- What comedy hosts typed ("Hindi and English"), read as readLanguages does: whole words, any case, in Orbit's order. The
-- text stays. Another category's is left over from when the event was comedy, and its page never showed it.
UPDATE "events" SET "languages" = array(
  select l.slug from unnest(array['telugu', 'hindi', 'english', 'urdu']) with ordinality as l(slug, n)
  where "events"."details"->>'language' ~* ('\y' || l.slug || '\y') order by l.n
) WHERE "category" = 'comedy' AND "details"->>'language' is not null;--> statement-breakpoint
-- Saves made before this that are still waiting: every type of the event starts selling later.
UPDATE "saves" SET "waits" = true WHERE "event_id" IN (
  select e.id from "events" e where e.status = 'published' and e.starts_at > now()
    and exists (select 1 from "ticket_types" t where t.event_id = e.id)
    and not exists (select 1 from "ticket_types" t where t.event_id = e.id and (t.sales_start_at is null or t.sales_start_at <= now()))
);
