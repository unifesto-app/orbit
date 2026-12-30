CREATE TABLE "disputes" (
	"id" text PRIMARY KEY NOT NULL,
	"razorpay_payment_id" text NOT NULL,
	"payment_id" uuid,
	"parent_id" text,
	"phase" text,
	"status" text DEFAULT 'open' NOT NULL,
	"reason_code" text,
	"reason_text" text,
	"amount_paise" integer NOT NULL,
	"deducted_paise" integer DEFAULT 0 NOT NULL,
	"fee" jsonb,
	"respond_by" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"submitted_by" uuid,
	"accepted_by" uuid,
	"orbit_bears" boolean DEFAULT false NOT NULL,
	"closed_at" timestamp with time zone,
	"synced_at" timestamp with time zone,
	"noted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "staff_roles" DROP CONSTRAINT "staff_roles_permissions";--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "disputes_payment_id_index" ON "disputes" USING btree ("payment_id");--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_permissions" CHECK (cardinality("staff_roles"."permissions") > 0 and "staff_roles"."permissions" <@ array['analytics', 'website', 'users', 'support', 'reports', 'rooms', 'requests', 'hosts', 'teams', 'events', 'check-in', 'venues', 'slot-holds', 'payments', 'bookings', 'refunds', 'disputes', 'payouts', 'payout-accounts', 'fees', 'failed-webhooks', 'app-content', 'notifications', 'staff', 'careers']::text[]);