CREATE TABLE "host_domains" (
	"host_id" uuid PRIMARY KEY NOT NULL,
	"domain" text NOT NULL,
	"cloudflare_id" text,
	"live_at" timestamp with time zone,
	"checked_at" timestamp with time zone,
	"missed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "host_domains" ADD CONSTRAINT "host_domains_host_id_hosts_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."hosts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "host_domains_proved" ON "host_domains" USING btree ("domain") WHERE "host_domains"."cloudflare_id" is not null;