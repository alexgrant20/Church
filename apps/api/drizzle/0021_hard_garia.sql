CREATE TYPE "public"."booking_payment_provider" AS ENUM('counter', 'midtrans');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'paid', 'failed');--> statement-breakpoint
ALTER TYPE "public"."ip_action" ADD VALUE 'booking';--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"booking_id" uuid NOT NULL,
	"payment_account_id" uuid,
	"provider" "booking_payment_provider" NOT NULL,
	"method" varchar(30) NOT NULL,
	"amount" bigint NOT NULL,
	"status" "payment_status" NOT NULL,
	"provider_ref" text,
	"redirect_url" text,
	"note" text,
	"recorded_by_person_id" uuid,
	"paid_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_payment_account_id_payment_accounts_id_fk" FOREIGN KEY ("payment_account_id") REFERENCES "public"."payment_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_person_id_people_id_fk" FOREIGN KEY ("recorded_by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payments_booking_id_index" ON "payments" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "payments_recorded_by_person_id_paid_at_index" ON "payments" USING btree ("recorded_by_person_id","paid_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_provider_ref_index" ON "payments" USING btree ("provider_ref") WHERE "payments"."provider_ref" is not null and "payments"."deleted_at" is null;