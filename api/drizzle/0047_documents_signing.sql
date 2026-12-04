CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"audience" text NOT NULL,
	"title" text NOT NULL,
	"version" integer NOT NULL,
	"body" text NOT NULL,
	"resign" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"published_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_slug_version" UNIQUE("slug","version"),
	CONSTRAINT "documents_audience" CHECK ("documents"."audience" in ('staff', 'host')),
	CONSTRAINT "documents_version_positive" CHECK ("documents"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"host_id" uuid,
	"invite_id" uuid,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"body" text NOT NULL,
	"body_sha256" text NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"typed_name" text,
	"phone" text,
	"ip" text,
	"user_agent" text,
	"signed_at" timestamp with time zone,
	"pdf_key" text,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	CONSTRAINT "signatures_signed_whole" CHECK (("signatures"."signed_at" is null) = ("signatures"."typed_name" is null) and ("signatures"."signed_at" is null) = ("signatures"."phone" is null) and ("signatures"."signed_at" is null) = ("signatures"."ip" is null) and ("signatures"."signed_at" is null) = ("signatures"."pdf_key" is null)),
	CONSTRAINT "signatures_signed_or_voided" CHECK ("signatures"."signed_at" is null or "signatures"."voided_at" is null)
);
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_one_draft" ON "documents" USING btree ("slug") WHERE "documents"."published_at" is null;--> statement-breakpoint
CREATE INDEX "signatures_user_id_index" ON "signatures" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "signatures_document_id_index" ON "signatures" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "signatures_host_id_index" ON "signatures" USING btree ("host_id");--> statement-breakpoint
CREATE UNIQUE INDEX "signatures_one_open" ON "signatures" USING btree ("document_id","user_id",coalesce("host_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "signatures"."signed_at" is null and "signatures"."voided_at" is null;