CREATE TABLE "music_house" (
	"family_id" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"key" text NOT NULL,
	"snapserver" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "music_house" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "music_house" ADD CONSTRAINT "music_house_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "music_house_own" ON "music_house" AS PERMISSIVE FOR ALL TO public USING ("music_house"."family_id" = nullif(current_setting('app.family_id', true), '')) WITH CHECK ("music_house"."family_id" = nullif(current_setting('app.family_id', true), ''));--> statement-breakpoint
CREATE POLICY "music_house_admin_reads" ON "music_house" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.is_admin', true) = 'true');