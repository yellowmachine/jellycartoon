CREATE TABLE "shortcut" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"path" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "shortcut_user_path" UNIQUE("user_id","path")
);
--> statement-breakpoint
ALTER TABLE "shortcut" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shortcut" ADD CONSTRAINT "shortcut_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "shortcut_own" ON "shortcut" AS PERMISSIVE FOR ALL TO public USING ("shortcut"."user_id" = nullif(current_setting('app.user_id', true), '')) WITH CHECK ("shortcut"."user_id" = nullif(current_setting('app.user_id', true), ''));