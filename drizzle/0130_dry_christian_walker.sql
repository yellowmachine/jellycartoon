CREATE TYPE "public"."game_clip_state" AS ENUM('pending', 'processing', 'ready', 'nothing', 'error', 'removed');--> statement-breakpoint
CREATE TABLE "game_clip" (
	"game_id" integer PRIMARY KEY NOT NULL,
	"state" "game_clip_state" DEFAULT 'pending' NOT NULL,
	"played" boolean DEFAULT false NOT NULL,
	"error" text,
	"asked_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_clip" ADD CONSTRAINT "game_clip_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_clip_state_idx" ON "game_clip" USING btree ("state","asked_at");