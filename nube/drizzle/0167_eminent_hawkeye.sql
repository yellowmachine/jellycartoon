CREATE TABLE "expense_tag_seen" (
	"family_id" text NOT NULL,
	"text" text NOT NULL,
	"up_to" integer NOT NULL,
	CONSTRAINT "expense_tag_seen_family_id_text_pk" PRIMARY KEY("family_id","text")
);
--> statement-breakpoint
ALTER TABLE "expense_tag_seen" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "expense_tag_rule" ADD COLUMN "by_ai" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_tag_seen" ADD CONSTRAINT "expense_tag_seen_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "expense_tag_seen_own" ON "expense_tag_seen" AS PERMISSIVE FOR ALL TO public USING ("expense_tag_seen"."family_id" = nullif(current_setting('app.family_id', true), '')) WITH CHECK ("expense_tag_seen"."family_id" = nullif(current_setting('app.family_id', true), ''));