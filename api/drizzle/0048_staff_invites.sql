CREATE TABLE "staff_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact" text NOT NULL,
	"user_id" uuid,
	"role_ids" uuid[] NOT NULL,
	"papers" jsonb NOT NULL,
	"reason" text NOT NULL,
	"invited_by" uuid NOT NULL,
	"invited_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"signed_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"ended_by" uuid,
	"end_reason" text,
	CONSTRAINT "staff_invites_ended" CHECK (("staff_invites"."ended_at" is null) = ("staff_invites"."end_reason" is null) and ("staff_invites"."ended_at" is null or "staff_invites"."signed_at" is null)),
	CONSTRAINT "staff_invites_roles" CHECK (cardinality("staff_invites"."role_ids") > 0)
);
--> statement-breakpoint
ALTER TABLE "staff_invites" ADD CONSTRAINT "staff_invites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_invites" ADD CONSTRAINT "staff_invites_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_invites" ADD CONSTRAINT "staff_invites_ended_by_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_invites_one_open" ON "staff_invites" USING btree ("contact") WHERE "staff_invites"."ended_at" is null and "staff_invites"."signed_at" is null;--> statement-breakpoint
CREATE INDEX "staff_invites_user_id_index" ON "staff_invites" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_invite_id_staff_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."staff_invites"("id") ON DELETE no action ON UPDATE no action;