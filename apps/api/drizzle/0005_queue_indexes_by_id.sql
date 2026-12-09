DROP INDEX "registrations_queue";--> statement-breakpoint
DROP INDEX "login_requests_queue";--> statement-breakpoint
CREATE INDEX "registrations_queue" ON "registrations" USING btree ("branch_id","status","id");--> statement-breakpoint
CREATE INDEX "login_requests_queue" ON "login_requests" USING btree ("branch_id","status","id");