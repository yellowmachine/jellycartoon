CREATE TABLE "health_card" (
	"family_id" text NOT NULL,
	"person_id" integer PRIMARY KEY NOT NULL,
	"card" text NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"consent_by" text,
	"consent_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "health_card" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "health_card" ADD CONSTRAINT "health_card_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_card" ADD CONSTRAINT "health_card_consent_by_user_id_fk" FOREIGN KEY ("consent_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_card" ADD CONSTRAINT "health_card_person_fk" FOREIGN KEY ("family_id","person_id") REFERENCES "public"."family_person"("family_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "health_card_own" ON "health_card" AS PERMISSIVE FOR ALL TO public USING ("health_card"."family_id" = nullif(current_setting('app.family_id', true), '')) WITH CHECK ("health_card"."family_id" = nullif(current_setting('app.family_id', true), ''));--> statement-breakpoint
CREATE POLICY "health_card_reads" ON "health_card" AS RESTRICTIVE FOR SELECT TO public USING ((current_setting('app.whole_family', true) = 'true' or exists (
	select 1 from "family_person"
	left join "family_member" on "family_member"."user_id" = "family_person"."user_id"
	where "family_person"."id" = "health_card"."person_id" and (
		("family_person"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque')
		or (("family_person"."user_id" is null or "family_member"."role" = 'peque') and exists (select 1 from "family_member" where "family_member"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque') and (
			exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id" and "kid_guardian"."guardian_id" = nullif(current_setting('app.user_id', true), ''))
			or not exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id")
		))
	)) or exists (select 1 from "family_person" where "family_person"."id" = "health_card"."person_id" and "family_person"."user_id" = nullif(current_setting('app.user_id', true), '')) or ("health_card"."shared" and exists (select 1 from "family_member" where "family_member"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque'))));--> statement-breakpoint
CREATE POLICY "health_card_adds" ON "health_card" AS RESTRICTIVE FOR INSERT TO public WITH CHECK (exists (
	select 1 from "family_person"
	left join "family_member" on "family_member"."user_id" = "family_person"."user_id"
	where "family_person"."id" = "health_card"."person_id" and (
		("family_person"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque')
		or (("family_person"."user_id" is null or "family_member"."role" = 'peque') and exists (select 1 from "family_member" where "family_member"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque') and (
			exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id" and "kid_guardian"."guardian_id" = nullif(current_setting('app.user_id', true), ''))
			or not exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id")
		))
	)));--> statement-breakpoint
CREATE POLICY "health_card_changes" ON "health_card" AS RESTRICTIVE FOR UPDATE TO public USING (exists (
	select 1 from "family_person"
	left join "family_member" on "family_member"."user_id" = "family_person"."user_id"
	where "family_person"."id" = "health_card"."person_id" and (
		("family_person"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque')
		or (("family_person"."user_id" is null or "family_member"."role" = 'peque') and exists (select 1 from "family_member" where "family_member"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque') and (
			exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id" and "kid_guardian"."guardian_id" = nullif(current_setting('app.user_id', true), ''))
			or not exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id")
		))
	))) WITH CHECK (exists (
	select 1 from "family_person"
	left join "family_member" on "family_member"."user_id" = "family_person"."user_id"
	where "family_person"."id" = "health_card"."person_id" and (
		("family_person"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque')
		or (("family_person"."user_id" is null or "family_member"."role" = 'peque') and exists (select 1 from "family_member" where "family_member"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque') and (
			exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id" and "kid_guardian"."guardian_id" = nullif(current_setting('app.user_id', true), ''))
			or not exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id")
		))
	)));--> statement-breakpoint
CREATE POLICY "health_card_deletes" ON "health_card" AS RESTRICTIVE FOR DELETE TO public USING (exists (
	select 1 from "family_person"
	left join "family_member" on "family_member"."user_id" = "family_person"."user_id"
	where "family_person"."id" = "health_card"."person_id" and (
		("family_person"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque')
		or (("family_person"."user_id" is null or "family_member"."role" = 'peque') and exists (select 1 from "family_member" where "family_member"."user_id" = nullif(current_setting('app.user_id', true), '') and "family_member"."role" <> 'peque') and (
			exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id" and "kid_guardian"."guardian_id" = nullif(current_setting('app.user_id', true), ''))
			or not exists (select 1 from "kid_guardian" where "kid_guardian"."kid_id" = "family_person"."user_id")
		))
	)));