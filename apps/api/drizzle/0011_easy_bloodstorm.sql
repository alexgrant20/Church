CREATE TYPE "public"."payment_provider" AS ENUM('midtrans');--> statement-breakpoint
CREATE TABLE "payment_accounts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"branch_id" uuid,
	"provider" "payment_provider" DEFAULT 'midtrans' NOT NULL,
	"is_production" boolean NOT NULL,
	"client_key" varchar(200) NOT NULL,
	"server_key_cipher" "bytea" NOT NULL,
	"server_key_last4" varchar(4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "payment_accounts" ADD CONSTRAINT "payment_accounts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_accounts_live_branch_provider" ON "payment_accounts" USING btree ("branch_id","provider") NULLS NOT DISTINCT WHERE "payment_accounts"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "payment_accounts_branch_id" ON "payment_accounts" USING btree ("branch_id");