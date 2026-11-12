CREATE TABLE "org_signing_secrets" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"key_prefix" text NOT NULL,
	"secret_enc" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "org_signing_secrets" ADD CONSTRAINT "org_signing_secrets_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "org_signing_secrets_org_idx" ON "org_signing_secrets" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "org_signing_secrets_one_active_idx" ON "org_signing_secrets" USING btree ("org_id") WHERE "org_signing_secrets"."status" = 'active';