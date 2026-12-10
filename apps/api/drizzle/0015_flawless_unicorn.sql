CREATE TYPE "public"."attendance_method" AS ENUM('home', 'check_in_page', 'door', 'staff');--> statement-breakpoint
CREATE TABLE "attendances" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"service_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"method" "attendance_method" NOT NULL,
	"checked_in_by_person_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "pre_check_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "pre_check_in_closes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "walk_in_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "expected_walk_in_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_checked_in_by_person_id_people_id_fk" FOREIGN KEY ("checked_in_by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendances_service_id_person_id_index" ON "attendances" USING btree ("service_id","person_id") WHERE "attendances"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "attendances_person_id_created_at_index" ON "attendances" USING btree ("person_id","created_at");--> statement-breakpoint
CREATE INDEX "attendances_service_id_id_index" ON "attendances" USING btree ("service_id","id");--> statement-breakpoint
CREATE INDEX "attendances_checked_in_by_person_id_index" ON "attendances" USING btree ("checked_in_by_person_id");--> statement-breakpoint
CREATE INDEX "services_ends_at_index" ON "services" USING btree ("ends_at");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_walk_in_count_nonnegative" CHECK ("services"."walk_in_count" >= 0);--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_expected_walk_in_count_nonnegative" CHECK ("services"."expected_walk_in_count" >= 0);