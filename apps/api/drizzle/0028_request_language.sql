ALTER TABLE "registrations" ADD COLUMN "locale" "locale" DEFAULT 'id' NOT NULL;--> statement-breakpoint
ALTER TABLE "login_requests" ADD COLUMN "locale" "locale" DEFAULT 'id' NOT NULL;