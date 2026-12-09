-- Rebuild the enum so the new value is usable in the same Drizzle transaction.
ALTER TYPE "public"."staff_role" RENAME TO "staff_role_previous";--> statement-breakpoint
CREATE TYPE "public"."staff_role" AS ENUM('superadmin', 'branch_admin', 'pastor');--> statement-breakpoint
ALTER TABLE "role_assignments" DROP CONSTRAINT "role_assignments_branch_scope";--> statement-breakpoint
ALTER TABLE "role_assignments" ALTER COLUMN "role" TYPE "public"."staff_role" USING "role"::text::"public"."staff_role";--> statement-breakpoint
ALTER TABLE "role_assignments" ADD CONSTRAINT "role_assignments_branch_scope" CHECK (("role" = 'superadmin') = ("branch_id" is null));--> statement-breakpoint
DROP TYPE "public"."staff_role_previous";--> statement-breakpoint
CREATE UNIQUE INDEX "role_assignments_one_pastor" ON "role_assignments" USING btree ("person_id") WHERE "role_assignments"."role" = 'pastor' and "role_assignments"."deleted_at" is null;
