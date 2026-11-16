ALTER TABLE "audit_logs" ALTER COLUMN "id" SET DEFAULT uuidv7();--> statement-breakpoint
CREATE INDEX "people_member_list_all_idx" ON "people" USING btree ("full_name","id") WHERE "people"."is_member" and "people"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "people_member_code_trgm_idx" ON "people" USING gin ("member_code" gin_trgm_ops);