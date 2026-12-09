ALTER TABLE "saved_place" ADD COLUMN "weather_score" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_place" ADD COLUMN "weather_at" timestamp with time zone;