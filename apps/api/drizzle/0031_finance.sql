CREATE TYPE "public"."finance_category_kind" AS ENUM('offering', 'income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."finance_entry_kind" AS ENUM('offering', 'income', 'expense', 'transfer');--> statement-breakpoint
CREATE TYPE "public"."finance_place" AS ENUM('cash', 'bank', 'midtrans');--> statement-breakpoint
ALTER TYPE "public"."attachment_owner" ADD VALUE 'finance_receipt';--> statement-breakpoint
CREATE TABLE "cashbooks" (
	"branch_id" uuid PRIMARY KEY NOT NULL,
	"currency" char(3) NOT NULL,
	"first_month" char(7) NOT NULL,
	"opening_cash" bigint NOT NULL,
	"opening_bank" bigint NOT NULL,
	"closed_through" char(7),
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cashbooks_first_month" CHECK ("cashbooks"."first_month" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "cashbooks_closed_through" CHECK ("cashbooks"."closed_through" >= "cashbooks"."first_month")
);
--> statement-breakpoint
CREATE TABLE "finance_categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"kind" "finance_category_kind" NOT NULL,
	"name" varchar(80) NOT NULL,
	"archived_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"branch_id" uuid NOT NULL,
	"kind" "finance_entry_kind" NOT NULL,
	"date" date NOT NULL,
	"amount" bigint NOT NULL,
	"place" "finance_place" NOT NULL,
	"to_place" "finance_place",
	"category_id" uuid,
	"note" text,
	"recorded_by_person_id" uuid NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp (3) with time zone,
	CONSTRAINT "finance_entries_amount" CHECK ("finance_entries"."amount" > 0),
	CONSTRAINT "finance_entries_shape" CHECK (case when "finance_entries"."kind" = 'transfer'
				then "finance_entries"."to_place" is not null and "finance_entries"."to_place" <> "finance_entries"."place" and "finance_entries"."category_id" is null
				else "finance_entries"."to_place" is null and "finance_entries"."category_id" is not null end)
);
--> statement-breakpoint
ALTER TABLE "cashbooks" ADD CONSTRAINT "cashbooks_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_branch_id_cashbooks_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."cashbooks"("branch_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_category_id_finance_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."finance_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_recorded_by_person_id_people_id_fk" FOREIGN KEY ("recorded_by_person_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "finance_categories_live_name" ON "finance_categories" USING btree ("kind",lower("name")) WHERE "finance_categories"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "finance_entries_branch_id_date_id_index" ON "finance_entries" USING btree ("branch_id","date","id");--> statement-breakpoint
CREATE INDEX "finance_entries_category_id_index" ON "finance_entries" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_entries_one_offering" ON "finance_entries" USING btree ("branch_id","date","category_id","place") WHERE "finance_entries"."kind" = 'offering' and "finance_entries"."deleted_at" is null;--> statement-breakpoint
INSERT INTO "finance_categories" ("kind", "name") VALUES
	('offering', 'Persembahan Utama'),
	('offering', 'Persembahan Gedung'),
	('income', 'Donasi'),
	('income', 'Pemasukan lain'),
	('expense', 'Listrik dan air'),
	('expense', 'Sewa'),
	('expense', 'Pemeliharaan'),
	('expense', 'Perlengkapan'),
	('expense', 'Transportasi'),
	('expense', 'Kegiatan'),
	('expense', 'Biaya bank dan pembayaran'),
	('expense', 'Pengeluaran lain');
