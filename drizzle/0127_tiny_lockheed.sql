CREATE TABLE "uploaded_track" (
	"path" text PRIMARY KEY NOT NULL,
	"size" bigint NOT NULL,
	"uploaded_at" timestamp DEFAULT now() NOT NULL
);
