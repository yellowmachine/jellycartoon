CREATE TABLE "screensaver_set" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"series_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"movie_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "screensaver_set_name_unique" UNIQUE("name")
);
