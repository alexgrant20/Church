DROP INDEX "audit_logs_entity_created_at";--> statement-breakpoint
CREATE INDEX "people_name_id" ON "people" USING btree ("full_name","id") WHERE "people"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "audit_logs_entity_id_order" ON "audit_logs" USING btree ("entity_type","entity_id","id");