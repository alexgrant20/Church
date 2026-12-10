CREATE TABLE "pre_check_ins" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"service_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"by_person_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "pre_check_ins" ADD CONSTRAINT "pre_check_ins_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pre_check_ins" ADD CONSTRAINT "pre_check_ins_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pre_check_ins" ADD CONSTRAINT "pre_check_ins_by_person_id_people_id_fk" FOREIGN KEY ("by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pre_check_ins_service_id_person_id_index" ON "pre_check_ins" USING btree ("service_id","person_id") WHERE "pre_check_ins"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "pre_check_ins_person_id_index" ON "pre_check_ins" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "pre_check_ins_by_person_id_index" ON "pre_check_ins" USING btree ("by_person_id");