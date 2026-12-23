ALTER TABLE "medication" ADD COLUMN "consent_by" text;--> statement-breakpoint
ALTER TABLE "medication" ADD COLUMN "consent_at" timestamp;--> statement-breakpoint
ALTER TABLE "medication" ADD CONSTRAINT "medication_consent_by_user_id_fk" FOREIGN KEY ("consent_by") REFERENCES "auth"."user"("id") ON DELETE set null ON UPDATE no action;