ALTER TABLE "auth"."user" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "user_better_auth" ON "auth"."user" AS PERMISSIVE FOR ALL TO public USING (current_user = 'nube_auth') WITH CHECK (current_user = 'nube_auth');--> statement-breakpoint
CREATE POLICY "user_changes" ON "auth"."user" AS PERMISSIVE FOR UPDATE TO public USING ("auth"."user"."id" = nullif(current_setting('app.user_id', true), '')
	or exists (select 1 from "family_member" where "family_member"."user_id" = "auth"."user"."id")
	or exists (select 1 from "invitation" where "invitation"."invited_by" = "auth"."user"."id"
		or lower("invitation"."email") = lower("auth"."user"."email"))
	or exists (select 1 from "family_link" where "auth"."user"."id" in ("family_link"."invited_by", "family_link"."accepted_by"))
	or current_setting('app.is_admin', true) = 'true') WITH CHECK ("auth"."user"."id" = nullif(current_setting('app.user_id', true), '')
	or exists (select 1 from "family_member" where "family_member"."user_id" = "auth"."user"."id")
	or exists (select 1 from "invitation" where "invitation"."invited_by" = "auth"."user"."id"
		or lower("invitation"."email") = lower("auth"."user"."email"))
	or exists (select 1 from "family_link" where "auth"."user"."id" in ("family_link"."invited_by", "family_link"."accepted_by"))
	or current_setting('app.is_admin', true) = 'true');--> statement-breakpoint
CREATE POLICY "user_reads" ON "auth"."user" AS PERMISSIVE FOR SELECT TO public USING ("auth"."user"."id" = nullif(current_setting('app.user_id', true), '')
	or exists (select 1 from "family_member" where "family_member"."user_id" = "auth"."user"."id")
	or exists (select 1 from "invitation" where "invitation"."invited_by" = "auth"."user"."id"
		or lower("invitation"."email") = lower("auth"."user"."email"))
	or exists (select 1 from "family_link" where "auth"."user"."id" in ("family_link"."invited_by", "family_link"."accepted_by"))
	or current_setting('app.is_admin', true) = 'true');