CREATE TABLE "pizca_source" (
	"id" serial PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"name" text NOT NULL,
	"def" jsonb NOT NULL,
	"added_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "pizca_source_name" UNIQUE("family_id","name")
);
--> statement-breakpoint
ALTER TABLE "pizca_source" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pizca_source" ADD CONSTRAINT "pizca_source_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pizca_source" ADD CONSTRAINT "pizca_source_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "pizca_source_own" ON "pizca_source" AS PERMISSIVE FOR ALL TO public USING ("pizca_source"."family_id" = nullif(current_setting('app.family_id', true), '')) WITH CHECK ("pizca_source"."family_id" = nullif(current_setting('app.family_id', true), ''));