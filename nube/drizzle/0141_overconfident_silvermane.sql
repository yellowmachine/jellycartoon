CREATE TABLE "energy_simulation" (
	"id" serial PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"name" text NOT NULL,
	"query" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "energy_simulation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "energy_simulation" ADD CONSTRAINT "energy_simulation_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "energy_simulation_family_idx" ON "energy_simulation" USING btree ("family_id");--> statement-breakpoint
CREATE POLICY "energy_simulation_own" ON "energy_simulation" AS PERMISSIVE FOR ALL TO public USING ("energy_simulation"."family_id" = nullif(current_setting('app.family_id', true), '')) WITH CHECK ("energy_simulation"."family_id" = nullif(current_setting('app.family_id', true), ''));