CREATE TABLE "product_measure" (
	"family_id" text NOT NULL,
	"text" text NOT NULL,
	"by_weight" boolean DEFAULT false NOT NULL,
	"units" integer DEFAULT 1 NOT NULL,
	"size" real,
	"unit" text,
	"by_hand" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "product_measure_family_id_text_pk" PRIMARY KEY("family_id","text")
);
--> statement-breakpoint
ALTER TABLE "product_measure" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_measure" ADD CONSTRAINT "product_measure_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "product_measure_own" ON "product_measure" AS PERMISSIVE FOR ALL TO public USING ("product_measure"."family_id" = nullif(current_setting('app.family_id', true), '')) WITH CHECK ("product_measure"."family_id" = nullif(current_setting('app.family_id', true), ''));