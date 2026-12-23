ALTER TABLE "car" ADD COLUMN "itv_until" date;--> statement-breakpoint
ALTER TABLE "car" ADD COLUMN "due_told" jsonb DEFAULT '{}'::jsonb NOT NULL;