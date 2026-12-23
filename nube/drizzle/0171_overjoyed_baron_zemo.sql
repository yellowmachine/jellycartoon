CREATE TABLE "emergency_contact" (
	"id" serial PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "emergency_contact" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "emergency_contact" ADD CONSTRAINT "emergency_contact_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "emergency_contact_own" ON "emergency_contact" AS PERMISSIVE FOR ALL TO public USING ("emergency_contact"."family_id" = nullif(current_setting('app.family_id', true), '')) WITH CHECK ("emergency_contact"."family_id" = nullif(current_setting('app.family_id', true), ''));