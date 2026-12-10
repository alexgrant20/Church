CREATE TYPE "public"."event_audience" AS ENUM('public', 'members');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "event_branches" (
	"event_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "event_branches_event_id_branch_id_pk" PRIMARY KEY("event_id","branch_id")
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"branch_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" text NOT NULL,
	"location" varchar(200) NOT NULL,
	"currency" char(3) NOT NULL,
	"audience" "event_audience" DEFAULT 'public' NOT NULL,
	"quota" integer,
	"max_people_per_booking" smallint DEFAULT 10 NOT NULL,
	"one_booking_per_person" boolean DEFAULT true NOT NULL,
	"names_required" boolean DEFAULT true NOT NULL,
	"ask_address" boolean DEFAULT false NOT NULL,
	"held_count" integer DEFAULT 0 NOT NULL,
	"booking_opens_at" timestamp (3) with time zone NOT NULL,
	"booking_closes_at" timestamp (3) with time zone NOT NULL,
	"status" "event_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "events_booking_order" CHECK ("events"."booking_closes_at" > "events"."booking_opens_at")
);
--> statement-breakpoint
CREATE TABLE "event_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"starts_at" timestamp (3) with time zone NOT NULL,
	"ends_at" timestamp (3) with time zone NOT NULL,
	"location" varchar(200),
	"capacity" integer,
	"held_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "event_sessions_time_order" CHECK ("event_sessions"."ends_at" > "event_sessions"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "ticket_types" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"price" bigint NOT NULL,
	"early_price" bigint,
	"early_until" timestamp (3) with time zone,
	"min_age" smallint,
	"max_age" smallint,
	"quota" integer,
	"held_count" integer DEFAULT 0 NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "ticket_types_early_pair" CHECK (("ticket_types"."early_price" is null) = ("ticket_types"."early_until" is null)),
	CONSTRAINT "ticket_types_nonnegative_prices" CHECK ("ticket_types"."price" >= 0 and "ticket_types"."early_price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "event_branches" ADD CONSTRAINT "event_branches_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_branches" ADD CONSTRAINT "event_branches_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_sessions" ADD CONSTRAINT "event_sessions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_types" ADD CONSTRAINT "ticket_types_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_branches_branch_id_index" ON "event_branches" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "events_branch_id_booking_closes_at_id_index" ON "events" USING btree ("branch_id","booking_closes_at","id");--> statement-breakpoint
CREATE INDEX "event_sessions_event_id_starts_at_index" ON "event_sessions" USING btree ("event_id","starts_at");--> statement-breakpoint
CREATE INDEX "ticket_types_event_id_index" ON "ticket_types" USING btree ("event_id");