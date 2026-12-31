CREATE TABLE "movie_poster" (
	"movie_id" integer PRIMARY KEY NOT NULL,
	"wikidata_id" text,
	"checked_at" timestamp,
	"found_at" timestamp,
	"own_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "movie_poster" ADD CONSTRAINT "movie_poster_movie_id_movie_id_fk" FOREIGN KEY ("movie_id") REFERENCES "public"."movie"("id") ON DELETE cascade ON UPDATE no action;