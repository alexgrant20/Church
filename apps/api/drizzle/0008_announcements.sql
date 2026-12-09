CREATE TABLE "announcement_branches" (
	"announcement_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "announcement_branches_announcement_id_branch_id_pk" PRIMARY KEY("announcement_id","branch_id")
);
--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"branch_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"event_date" date,
	"link_url" varchar(500),
	"show_from" date NOT NULL,
	"show_until" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "announcements_show_order" CHECK ("announcements"."show_until" >= "announcements"."show_from"),
	CONSTRAINT "announcements_link_https" CHECK ("announcements"."link_url" is null or "announcements"."link_url" like 'https://%')
);
--> statement-breakpoint
ALTER TABLE "announcement_branches" ADD CONSTRAINT "announcement_branches_announcement_id_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."announcements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcement_branches" ADD CONSTRAINT "announcement_branches_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "announcement_branches_branch_id_index" ON "announcement_branches" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "announcements_branch_id_show_until_id_index" ON "announcements" USING btree ("branch_id","show_until" DESC NULLS LAST,"id");