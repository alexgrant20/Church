ALTER TABLE "people" DROP CONSTRAINT "people_identity_pair";--> statement-breakpoint
DROP INDEX "people_identity_live";--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "identity_cipher" "bytea";--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "identity_hash" "bytea";--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "identity_masked" varchar(20);--> statement-breakpoint
CREATE UNIQUE INDEX "people_identity_live" ON "people" USING btree ("identity_type","identity_hash") WHERE "people"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "people" DROP COLUMN "identity_number";--> statement-breakpoint
-- Existing development records have no sealed identity to pair with this type.
UPDATE "people" SET "identity_type" = NULL WHERE "identity_type" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_identity_seal" CHECK (("people"."identity_hash" is null) = ("people"."identity_cipher" is null) and
				("people"."identity_hash" is null) = ("people"."identity_masked" is null));--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_identity_pair" CHECK (("people"."identity_type" is null) = ("people"."identity_hash" is null));
