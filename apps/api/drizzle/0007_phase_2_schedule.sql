CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
CREATE TYPE "public"."service_language" AS ENUM('id', 'en', 'zh');--> statement-breakpoint
CREATE TYPE "public"."service_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "service_branches" (
	"service_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "service_branches_service_id_branch_id_pk" PRIMARY KEY("service_id","branch_id")
);
--> statement-breakpoint
CREATE TABLE "service_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"branch_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"weekday" smallint NOT NULL,
	"start_time" time NOT NULL,
	"duration_minutes" smallint NOT NULL,
	"language" "service_language" NOT NULL,
	"location" varchar(150),
	"generated_until" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"branch_id" uuid NOT NULL,
	"template_id" uuid,
	"name" varchar(100) NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"language" "service_language" NOT NULL,
	"location" varchar(150),
	"worship_leader" varchar(150),
	"speaker_person_id" uuid,
	"visiting_speaker_name" varchar(150),
	"visiting_speaker_church" varchar(150),
	"sermon_title" varchar(200),
	"bible_passage" varchar(200),
	"summary" text,
	"summary_updated_at" timestamp with time zone,
	"status" "service_status" DEFAULT 'draft' NOT NULL,
	"edited" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "services_time_order" CHECK ("services"."ends_at" > "services"."starts_at"),
	CONSTRAINT "services_one_speaker_kind" CHECK ("services"."speaker_person_id" is null or "services"."visiting_speaker_name" is null),
	CONSTRAINT "services_published_has_speaker" CHECK ("services"."status" <> 'published' or "services"."speaker_person_id" is not null or "services"."visiting_speaker_name" is not null)
);
--> statement-breakpoint
ALTER TABLE "service_branches" ADD CONSTRAINT "service_branches_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_branches" ADD CONSTRAINT "service_branches_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_templates" ADD CONSTRAINT "service_templates_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_template_id_service_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."service_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_speaker_person_id_people_id_fk" FOREIGN KEY ("speaker_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "service_branches_branch_id_index" ON "service_branches" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "service_templates_branch_id_index" ON "service_templates" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "services_branch_id_starts_at_id_index" ON "services" USING btree ("branch_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "services_speaker_person_id_starts_at_id_index" ON "services" USING btree ("speaker_person_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "services_template_id_index" ON "services" USING btree ("template_id");
--> statement-breakpoint
ALTER TABLE services ADD CONSTRAINT services_speaker_no_overlap EXCLUDE USING gist (speaker_person_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (deleted_at IS NULL AND speaker_person_id IS NOT NULL);
