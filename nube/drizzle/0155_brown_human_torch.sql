ALTER TYPE "public"."alarm_action" ADD VALUE 'musica';--> statement-breakpoint
ALTER TABLE "alarm" ADD COLUMN "music" jsonb;