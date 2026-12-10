CREATE TYPE "public"."event_question_kind" AS ENUM('text', 'choice', 'yes_no');--> statement-breakpoint
CREATE TABLE "event_add_ons" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"price" bigint NOT NULL,
	"stock" integer,
	"held_count" integer DEFAULT 0 NOT NULL,
	"choices" text[],
	"sort" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone
);
--> statement-breakpoint
CREATE TABLE "event_questions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"label" varchar(200) NOT NULL,
	"kind" "event_question_kind" NOT NULL,
	"choices" text[],
	"required" boolean DEFAULT false NOT NULL,
	"per_person" boolean DEFAULT false NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "event_add_ons" ADD CONSTRAINT "event_add_ons_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_questions" ADD CONSTRAINT "event_questions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_add_ons_event_id_index" ON "event_add_ons" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "event_questions_event_id_index" ON "event_questions" USING btree ("event_id");