CREATE TYPE "public"."booking_channel" AS ENUM('online', 'counter');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('pending', 'confirmed', 'waitlisted', 'cancelled', 'expired');--> statement-breakpoint
CREATE TABLE "booking_add_ons" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"booking_person_id" uuid NOT NULL,
	"add_on_id" uuid NOT NULL,
	"choice" text,
	"price" bigint NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone
);
--> statement-breakpoint
CREATE TABLE "booking_answers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"booking_id" uuid NOT NULL,
	"booking_person_id" uuid,
	"question_id" uuid NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone
);
--> statement-breakpoint
CREATE TABLE "booking_people" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"booking_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"person_id" uuid,
	"name" text,
	"birth_date" date,
	"ticket_type_id" uuid NOT NULL,
	"price" bigint NOT NULL,
	"unique_person" boolean DEFAULT false NOT NULL,
	"checked_in_at" timestamp (3) with time zone,
	"checked_in_by_person_id" uuid,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"booker_person_id" uuid,
	"guest_name" text,
	"guest_email" text,
	"guest_phone" text,
	"guest_address" text,
	"guest_ip_hash" "bytea",
	"consent_at" timestamp (3) with time zone,
	"channel" "booking_channel" NOT NULL,
	"created_by_person_id" uuid,
	"status" "booking_status" NOT NULL,
	"hold_until" timestamp (3) with time zone,
	"total" bigint NOT NULL,
	"adjustment" bigint DEFAULT 0 NOT NULL,
	"adjustment_reason" text,
	"refund_due" boolean DEFAULT false NOT NULL,
	"ticket_code" char(8) NOT NULL,
	"access_token_hash" "bytea",
	"cancel_reason" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "bookings_online_contact" CHECK ("bookings"."channel" = 'counter' or "bookings"."booker_person_id" is not null or "bookings"."guest_email" is not null),
	CONSTRAINT "bookings_ticket_code_alphabet" CHECK ("bookings"."ticket_code" ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$')
);
--> statement-breakpoint
ALTER TABLE "booking_add_ons" ADD CONSTRAINT "booking_add_ons_booking_person_id_booking_people_id_fk" FOREIGN KEY ("booking_person_id") REFERENCES "public"."booking_people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_add_ons" ADD CONSTRAINT "booking_add_ons_add_on_id_event_add_ons_id_fk" FOREIGN KEY ("add_on_id") REFERENCES "public"."event_add_ons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_answers" ADD CONSTRAINT "booking_answers_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_answers" ADD CONSTRAINT "booking_answers_booking_person_id_booking_people_id_fk" FOREIGN KEY ("booking_person_id") REFERENCES "public"."booking_people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_answers" ADD CONSTRAINT "booking_answers_question_id_event_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."event_questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_people" ADD CONSTRAINT "booking_people_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_people" ADD CONSTRAINT "booking_people_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_people" ADD CONSTRAINT "booking_people_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_people" ADD CONSTRAINT "booking_people_ticket_type_id_ticket_types_id_fk" FOREIGN KEY ("ticket_type_id") REFERENCES "public"."ticket_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_people" ADD CONSTRAINT "booking_people_checked_in_by_person_id_people_id_fk" FOREIGN KEY ("checked_in_by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_session_id_event_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."event_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_booker_person_id_people_id_fk" FOREIGN KEY ("booker_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_created_by_person_id_people_id_fk" FOREIGN KEY ("created_by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_add_ons_booking_person_id_index" ON "booking_add_ons" USING btree ("booking_person_id");--> statement-breakpoint
CREATE INDEX "booking_add_ons_add_on_id_index" ON "booking_add_ons" USING btree ("add_on_id");--> statement-breakpoint
CREATE INDEX "booking_answers_booking_id_index" ON "booking_answers" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "booking_people_booking_id_index" ON "booking_people" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "booking_people_ticket_type_id_index" ON "booking_people" USING btree ("ticket_type_id");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_people_one_per_event" ON "booking_people" USING btree ("event_id","person_id") WHERE "booking_people"."unique_person" and "booking_people"."person_id" is not null and "booking_people"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_ticket_code_live" ON "bookings" USING btree ("ticket_code") WHERE "bookings"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "bookings_session_id_status_created_at_id_index" ON "bookings" USING btree ("session_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "bookings_event_id_status_created_at_id_index" ON "bookings" USING btree ("event_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "bookings_booker_person_id_created_at_id_index" ON "bookings" USING btree ("booker_person_id","created_at","id");--> statement-breakpoint
CREATE INDEX "bookings_event_id_guest_ip_hash_index" ON "bookings" USING btree ("event_id","guest_ip_hash");--> statement-breakpoint
CREATE INDEX "bookings_status_hold_until_index" ON "bookings" USING btree ("status","hold_until");