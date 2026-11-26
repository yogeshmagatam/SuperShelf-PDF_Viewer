CREATE TABLE "viewer_presence" (
	"document_id" text NOT NULL,
	"session_id" text NOT NULL,
	"org_id" text NOT NULL,
	"page" integer,
	"device" text,
	"country" text,
	"city" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "viewer_presence_document_id_session_id_pk" PRIMARY KEY("document_id","session_id")
);
--> statement-breakpoint
ALTER TABLE "analytics_events" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "viewer_presence" ADD CONSTRAINT "viewer_presence_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "viewer_presence" ADD CONSTRAINT "viewer_presence_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "viewer_presence_org_idx" ON "viewer_presence" USING btree ("org_id","last_seen_at");