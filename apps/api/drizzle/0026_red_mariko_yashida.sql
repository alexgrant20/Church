CREATE TYPE "public"."locale" AS ENUM('id', 'en', 'zh-Hans', 'zh-Hant');--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "locale" "locale";