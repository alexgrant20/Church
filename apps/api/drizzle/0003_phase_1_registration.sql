CREATE TYPE "public"."decision_status" AS ENUM('pending', 'approved', 'declined');--> statement-breakpoint
CREATE TYPE "public"."email_code_purpose" AS ENUM('registration', 'login_request', 'email_change');--> statement-breakpoint
CREATE TYPE "public"."ip_action" AS ENUM('code', 'submit');--> statement-breakpoint
CREATE TYPE "public"."registration_kind" AS ENUM('household', 'addition');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('pending', 'sent', 'failed');--> statement-breakpoint
CREATE TABLE "email_codes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"purpose" "email_code_purpose" NOT NULL,
	"email" varchar(255) NOT NULL,
	"email_hash" char(64) NOT NULL,
	"person_id" uuid,
	"code_hash" char(64) NOT NULL,
	"challenge_hash" char(64) NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_codes_challenge_hash_unique" UNIQUE("challenge_hash")
);
--> statement-breakpoint
CREATE TABLE "ip_throttles" (
	"ip_hash" char(64) NOT NULL,
	"action" "ip_action" NOT NULL,
	"count" smallint NOT NULL,
	"window_started_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ip_throttles_ip_hash_action_pk" PRIMARY KEY("ip_hash","action")
);
--> statement-breakpoint
CREATE TABLE "registration_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"branch_id" uuid NOT NULL,
	"token" varchar(64) NOT NULL,
	"created_by_person_id" uuid NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registration_links_token" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "registrations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"branch_id" uuid NOT NULL,
	"kind" "registration_kind" NOT NULL,
	"target_household_id" uuid,
	"status" "decision_status" DEFAULT 'pending' NOT NULL,
	"payload" jsonb NOT NULL,
	"contact_email" varchar(255) NOT NULL,
	"submitted_by_person_id" uuid,
	"decline_reason" text,
	"decided_by_person_id" uuid,
	"decided_at" timestamp with time zone,
	"household_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registrations_target_for_addition" CHECK (("registrations"."target_household_id" is not null) = ("registrations"."kind" = 'addition'))
);
--> statement-breakpoint
CREATE TABLE "email_outbox" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"to_email" varchar(255) NOT NULL,
	"subject" varchar(255) NOT NULL,
	"body" text NOT NULL,
	"status" "outbox_status" DEFAULT 'pending' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_codes" ADD CONSTRAINT "email_codes_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_links" ADD CONSTRAINT "registration_links_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_links" ADD CONSTRAINT "registration_links_created_by_person_id_people_id_fk" FOREIGN KEY ("created_by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_target_household_id_households_id_fk" FOREIGN KEY ("target_household_id") REFERENCES "public"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_submitted_by_person_id_people_id_fk" FOREIGN KEY ("submitted_by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_decided_by_person_id_people_id_fk" FOREIGN KEY ("decided_by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_codes_email_purpose_created_at" ON "email_codes" USING btree ("email_hash","purpose","created_at");--> statement-breakpoint
CREATE INDEX "email_codes_created_at" ON "email_codes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ip_throttles_window_started_at" ON "ip_throttles" USING btree ("window_started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "registration_links_live_branch" ON "registration_links" USING btree ("branch_id") WHERE "registration_links"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "registrations_queue" ON "registrations" USING btree ("branch_id","status","created_at","id");--> statement-breakpoint
CREATE INDEX "email_outbox_status_next_attempt_at" ON "email_outbox" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "email_outbox_sent_at" ON "email_outbox" USING btree ("sent_at");