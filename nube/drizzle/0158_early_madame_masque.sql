ALTER TABLE "wish" ADD COLUMN "tracking_url" text;--> statement-breakpoint
ALTER TABLE "wish" ADD COLUMN "received_on" date;--> statement-breakpoint
ALTER TABLE "wish" ADD COLUMN "direct" boolean DEFAULT false NOT NULL;