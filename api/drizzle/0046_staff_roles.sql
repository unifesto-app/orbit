CREATE TABLE "staff_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"permissions" text[] NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "staff_roles_permissions" CHECK (cardinality("staff_roles"."permissions") > 0 and "staff_roles"."permissions" <@ array['people', 'hosts', 'queues', 'money', 'platform', 'staff']::text[])
);
--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_roles_one_name" ON "staff_roles" USING btree (lower("name")) WHERE "staff_roles"."ended_at" is null;--> statement-breakpoint
-- Grants move from features to roles: one starter role per feature, holding just it, so nobody's access changes.
INSERT INTO "staff_roles" ("name", "permissions") VALUES
	('People', array['people']),
	('Hosts and events', array['hosts']),
	('Queues', array['queues']),
	('Money', array['money']),
	('Platform', array['platform']),
	('Staff', array['staff']);--> statement-breakpoint
ALTER TABLE "staff_grants" ADD COLUMN "role_id" uuid;--> statement-breakpoint
-- Every grant, open or ended, takes the starter role of its feature.
UPDATE "staff_grants" g SET "role_id" = r."id" FROM "staff_roles" r WHERE r."permissions" = array[g."feature"]::text[];--> statement-breakpoint
ALTER TABLE "staff_grants" ALTER COLUMN "role_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_grants" ADD CONSTRAINT "staff_grants_role_id_staff_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."staff_roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
DROP INDEX "staff_grants_one_open";--> statement-breakpoint
CREATE UNIQUE INDEX "staff_grants_one_open" ON "staff_grants" USING btree ("user_id","role_id") WHERE "staff_grants"."ended_at" is null;--> statement-breakpoint
ALTER TABLE "staff_grants" DROP COLUMN "feature";--> statement-breakpoint
-- The staff access emails now name the role: wording saved in Galaxy follows the renamed variables.
UPDATE "notification_templates" SET
	"subject" = replace(replace("subject", '{features}', '{roles}'), '{feature}', '{role}'),
	"title" = replace(replace("title", '{features}', '{roles}'), '{feature}', '{role}'),
	"body" = replace(replace("body", '{features}', '{roles}'), '{feature}', '{role}')
WHERE "kind" IN ('staffGrantAdded', 'staffGrantStarted', 'staffGrantEnded');
