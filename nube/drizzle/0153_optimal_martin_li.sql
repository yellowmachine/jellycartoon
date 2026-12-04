CREATE SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "account" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "jwks" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_access_token" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_client" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_client_assertion" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_client_resource" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_consent" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_refresh_token" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "oauth_resource" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "session" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "two_factor" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "verification" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."account" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."jwks" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."oauth_access_token" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."oauth_client" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."oauth_client_assertion" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."oauth_client_resource" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."oauth_consent" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."oauth_refresh_token" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."oauth_resource" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."session" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."two_factor" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."user" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "public"."verification" SET SCHEMA "auth";
--> statement-breakpoint
ALTER TABLE "alarm" DROP CONSTRAINT "alarm_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "bank_account" DROP CONSTRAINT "bank_account_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "bank_link" DROP CONSTRAINT "bank_link_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "bank_payment" DROP CONSTRAINT "bank_payment_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "body_weight" DROP CONSTRAINT "body_weight_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "calendar_event" DROP CONSTRAINT "calendar_event_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "call" DROP CONSTRAINT "call_caller_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "call" DROP CONSTRAINT "call_callee_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "car" DROP CONSTRAINT "car_parked_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "car_driver" DROP CONSTRAINT "car_driver_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "chat_message" DROP CONSTRAINT "chat_message_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "expense" DROP CONSTRAINT "expense_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "expense_favorite" DROP CONSTRAINT "expense_favorite_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "family_link" DROP CONSTRAINT "family_link_invited_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "family_link" DROP CONSTRAINT "family_link_accepted_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "family_member" DROP CONSTRAINT "family_member_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "family_person" DROP CONSTRAINT "family_person_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "fridge_item" DROP CONSTRAINT "fridge_item_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "fridge_note" DROP CONSTRAINT "fridge_note_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "heard" DROP CONSTRAINT "heard_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "homework" DROP CONSTRAINT "homework_kid_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "homework" DROP CONSTRAINT "homework_created_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "inbox" DROP CONSTRAINT "inbox_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "inbox" DROP CONSTRAINT "inbox_from_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "income" DROP CONSTRAINT "income_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "invitation" DROP CONSTRAINT "invitation_invited_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "kid_account" DROP CONSTRAINT "kid_account_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "kid_guardian" DROP CONSTRAINT "kid_guardian_kid_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "kid_guardian" DROP CONSTRAINT "kid_guardian_guardian_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "kid_login_request" DROP CONSTRAINT "kid_login_request_kid_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "kid_login_request" DROP CONSTRAINT "kid_login_request_decided_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "kid_permit" DROP CONSTRAINT "kid_permit_kid_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "kid_permit" DROP CONSTRAINT "kid_permit_granted_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "location_point" DROP CONSTRAINT "location_point_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "map_device" DROP CONSTRAINT "map_device_created_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "medication" DROP CONSTRAINT "medication_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "medication_dose" DROP CONSTRAINT "medication_dose_taken_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "memory" DROP CONSTRAINT "memory_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "msg_backup" DROP CONSTRAINT "msg_backup_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "msg_device" DROP CONSTRAINT "msg_device_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "msg_file" DROP CONSTRAINT "msg_file_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "msg_member" DROP CONSTRAINT "msg_member_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "news_link" DROP CONSTRAINT "news_link_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "note" DROP CONSTRAINT "note_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "own_game_cartridge" DROP CONSTRAINT "own_game_cartridge_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "own_game_save" DROP CONSTRAINT "own_game_save_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "own_game_session" DROP CONSTRAINT "own_game_session_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "owntracks_day" DROP CONSTRAINT "owntracks_day_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "owntracks_event" DROP CONSTRAINT "owntracks_event_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "owntracks_link" DROP CONSTRAINT "owntracks_link_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "paper" DROP CONSTRAINT "paper_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "planned_trip" DROP CONSTRAINT "planned_trip_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "podcast_progress" DROP CONSTRAINT "podcast_progress_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "podcast_subscription" DROP CONSTRAINT "podcast_subscription_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "prayer" DROP CONSTRAINT "prayer_created_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "push_subscription" DROP CONSTRAINT "push_subscription_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "recipe" DROP CONSTRAINT "recipe_created_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "recipe_site" DROP CONSTRAINT "recipe_site_created_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "recurring_expense" DROP CONSTRAINT "recurring_expense_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "recurring_income" DROP CONSTRAINT "recurring_income_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "report" DROP CONSTRAINT "report_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "rule" DROP CONSTRAINT "rule_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "saved_place" DROP CONSTRAINT "saved_place_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "saved_route" DROP CONSTRAINT "saved_route_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "section_visit" DROP CONSTRAINT "section_visit_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "shopping_photo" DROP CONSTRAINT "shopping_photo_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "shortcut" DROP CONSTRAINT "shortcut_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "trip" DROP CONSTRAINT "trip_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "trip_photo" DROP CONSTRAINT "trip_photo_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "trusted_device" DROP CONSTRAINT "trusted_device_created_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "user_data_key" DROP CONSTRAINT "user_data_key_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "user_secret" DROP CONSTRAINT "user_secret_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "waitlist" DROP CONSTRAINT "waitlist_referred_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "walk" DROP CONSTRAINT "walk_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "walk_photo" DROP CONSTRAINT "walk_photo_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "walk_share" DROP CONSTRAINT "walk_share_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "watch_log" DROP CONSTRAINT "watch_log_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "wish" DROP CONSTRAINT "wish_added_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "wish" DROP CONSTRAINT "wish_gift_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "wish" DROP CONSTRAINT "wish_bought_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "alarm" ADD CONSTRAINT "alarm_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_account" ADD CONSTRAINT "bank_account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_link" ADD CONSTRAINT "bank_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_payment" ADD CONSTRAINT "bank_payment_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "body_weight" ADD CONSTRAINT "body_weight_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_event" ADD CONSTRAINT "calendar_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_caller_id_user_id_fk" FOREIGN KEY ("caller_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_callee_id_user_id_fk" FOREIGN KEY ("callee_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car" ADD CONSTRAINT "car_parked_by_user_id_fk" FOREIGN KEY ("parked_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_driver" ADD CONSTRAINT "car_driver_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_message" ADD CONSTRAINT "chat_message_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense" ADD CONSTRAINT "expense_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_favorite" ADD CONSTRAINT "expense_favorite_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_link" ADD CONSTRAINT "family_link_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_link" ADD CONSTRAINT "family_link_accepted_by_user_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_member" ADD CONSTRAINT "family_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_person" ADD CONSTRAINT "family_person_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fridge_item" ADD CONSTRAINT "fridge_item_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fridge_note" ADD CONSTRAINT "fridge_note_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "heard" ADD CONSTRAINT "heard_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "homework" ADD CONSTRAINT "homework_kid_id_user_id_fk" FOREIGN KEY ("kid_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "homework" ADD CONSTRAINT "homework_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox" ADD CONSTRAINT "inbox_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox" ADD CONSTRAINT "inbox_from_user_id_user_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "income" ADD CONSTRAINT "income_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kid_account" ADD CONSTRAINT "kid_account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kid_guardian" ADD CONSTRAINT "kid_guardian_kid_id_user_id_fk" FOREIGN KEY ("kid_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kid_guardian" ADD CONSTRAINT "kid_guardian_guardian_id_user_id_fk" FOREIGN KEY ("guardian_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kid_login_request" ADD CONSTRAINT "kid_login_request_kid_id_user_id_fk" FOREIGN KEY ("kid_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kid_login_request" ADD CONSTRAINT "kid_login_request_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kid_permit" ADD CONSTRAINT "kid_permit_kid_id_user_id_fk" FOREIGN KEY ("kid_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kid_permit" ADD CONSTRAINT "kid_permit_granted_by_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_point" ADD CONSTRAINT "location_point_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "map_device" ADD CONSTRAINT "map_device_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medication" ADD CONSTRAINT "medication_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medication_dose" ADD CONSTRAINT "medication_dose_taken_by_user_id_fk" FOREIGN KEY ("taken_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memory" ADD CONSTRAINT "memory_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "msg_backup" ADD CONSTRAINT "msg_backup_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "msg_device" ADD CONSTRAINT "msg_device_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "msg_file" ADD CONSTRAINT "msg_file_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "msg_member" ADD CONSTRAINT "msg_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "news_link" ADD CONSTRAINT "news_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note" ADD CONSTRAINT "note_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "own_game_cartridge" ADD CONSTRAINT "own_game_cartridge_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "own_game_save" ADD CONSTRAINT "own_game_save_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "own_game_session" ADD CONSTRAINT "own_game_session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owntracks_day" ADD CONSTRAINT "owntracks_day_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owntracks_event" ADD CONSTRAINT "owntracks_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owntracks_link" ADD CONSTRAINT "owntracks_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper" ADD CONSTRAINT "paper_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_trip" ADD CONSTRAINT "planned_trip_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "podcast_progress" ADD CONSTRAINT "podcast_progress_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "podcast_subscription" ADD CONSTRAINT "podcast_subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prayer" ADD CONSTRAINT "prayer_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe" ADD CONSTRAINT "recipe_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_site" ADD CONSTRAINT "recipe_site_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_expense" ADD CONSTRAINT "recurring_expense_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_income" ADD CONSTRAINT "recurring_income_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule" ADD CONSTRAINT "rule_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_place" ADD CONSTRAINT "saved_place_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_route" ADD CONSTRAINT "saved_route_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_visit" ADD CONSTRAINT "section_visit_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_photo" ADD CONSTRAINT "shopping_photo_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shortcut" ADD CONSTRAINT "shortcut_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip" ADD CONSTRAINT "trip_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_photo" ADD CONSTRAINT "trip_photo_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trusted_device" ADD CONSTRAINT "trusted_device_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_data_key" ADD CONSTRAINT "user_data_key_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_secret" ADD CONSTRAINT "user_secret_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist" ADD CONSTRAINT "waitlist_referred_by_user_id_fk" FOREIGN KEY ("referred_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk" ADD CONSTRAINT "walk_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_photo" ADD CONSTRAINT "walk_photo_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_share" ADD CONSTRAINT "walk_share_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch_log" ADD CONSTRAINT "watch_log_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish" ADD CONSTRAINT "wish_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish" ADD CONSTRAINT "wish_gift_by_user_id_fk" FOREIGN KEY ("gift_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish" ADD CONSTRAINT "wish_bought_by_user_id_fk" FOREIGN KEY ("bought_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;